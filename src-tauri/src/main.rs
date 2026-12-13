#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

use std::io::Write;
use std::net::{SocketAddr, TcpStream};
use std::path::{Path, PathBuf};
use std::process::{Child, Command, Stdio};
use std::sync::Mutex;
use std::time::{Duration, Instant};

#[cfg(windows)]
use std::os::windows::process::CommandExt;

use tauri::menu::{Menu, MenuItem};
use tauri::tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent};
use tauri::{AppHandle, Manager, RunEvent, WindowEvent};

const BACKEND_PORT: u16 = 3456;
const BACKEND_URL: &str = "http://localhost:3456";

#[cfg(windows)]
const CREATE_NO_WINDOW: u32 = 0x08000000;

struct BackendState(Mutex<Option<Child>>);

fn resolve_project_root() -> PathBuf {
    if let Ok(env_root) = std::env::var("JARVIS_ROOT") {
        let p = PathBuf::from(env_root);
        if p.join("server").join("index.js").is_file() {
            return p;
        }
    }

    if let Ok(exe_path) = std::env::current_exe() {
        let mut dir_opt = exe_path.parent();
        for _ in 0..6 {
            if let Some(dir) = dir_opt {
                if dir.join("server").join("index.js").is_file() {
                    return dir.to_path_buf();
                }
                dir_opt = dir.parent();
            } else {
                break;
            }
        }
    }

    let manifest_dir = PathBuf::from(env!("CARGO_MANIFEST_DIR"));
    manifest_dir
        .parent()
        .map(|p| p.to_path_buf())
        .unwrap_or(manifest_dir)
}

fn port_is_open(port: u16) -> bool {
    let addr = SocketAddr::from(([127, 0, 0, 1], port));
    TcpStream::connect_timeout(&addr, Duration::from_millis(200)).is_ok()
}

fn spawn_backend(root: &Path) -> Option<Child> {
    if !root.join("dist").join("index.html").is_file() {
        eprintln!(
            "[JARVIS Desktop] Warning: dist/index.html missing under {}",
            root.display()
        );
    }

    let mut cmd = Command::new("node");
    cmd.arg("server/index.js")
        .current_dir(root)
        .stdin(Stdio::null())
        .stdout(Stdio::null())
        .stderr(Stdio::null());

    #[cfg(windows)]
    cmd.creation_flags(CREATE_NO_WINDOW);

    match cmd.spawn() {
        Ok(child) => Some(child),
        Err(err) => {
            eprintln!("[JARVIS Desktop] Failed to spawn Node backend: {err}");
            None
        }
    }
}

fn shutdown_backend(state: &BackendState) {
    let child_opt = {
        let mut guard = match state.0.lock() {
            Ok(g) => g,
            Err(poisoned) => poisoned.into_inner(),
        };
        guard.take()
    };

    let Some(mut child) = child_opt else {
        return;
    };

    let pid = child.id();

    // Ask Express to run its clean shutdown handler (wakeWordService, localSttService, MCP, etc.)
    let addr = SocketAddr::from(([127, 0, 0, 1], BACKEND_PORT));
    if let Ok(mut stream) = TcpStream::connect_timeout(&addr, Duration::from_millis(200)) {
        let _ = stream.set_write_timeout(Some(Duration::from_millis(200)));
        let _ = stream.write_all(
            b"POST /api/system/shutdown HTTP/1.1\r\nHost: 127.0.0.1:3456\r\nContent-Length: 0\r\nConnection: close\r\n\r\n",
        );
        let _ = stream.flush();
    }

    // Wait up to 900ms for graceful process exit
    let deadline = Instant::now() + Duration::from_millis(900);
    while Instant::now() < deadline {
        match child.try_wait() {
            Ok(Some(_)) => return,
            Ok(None) => std::thread::sleep(Duration::from_millis(50)),
            Err(_) => break,
        }
    }

    // Force-terminate process tree so no node/python worker processes are left behind
    #[cfg(windows)]
    {
        let mut kill_cmd = Command::new("taskkill");
        kill_cmd
            .args(["/PID", &pid.to_string(), "/T", "/F"])
            .stdin(Stdio::null())
            .stdout(Stdio::null())
            .stderr(Stdio::null())
            .creation_flags(CREATE_NO_WINDOW);
        let _ = kill_cmd.status();
    }

    let _ = child.kill();
    let _ = child.wait();
}

fn show_main_window(app: &AppHandle) {
    if let Some(window) = app.get_webview_window("main") {
        let _ = window.unminimize();
        let _ = window.show();
        let _ = window.set_focus();
    }
}

fn main() {
    let app = tauri::Builder::default()
        .manage(BackendState(Mutex::new(None)))
        .setup(|app| {
            let show_item =
                MenuItem::with_id(app, "show", "Show J.A.R.V.I.S.", true, None::<&str>)?;
            let quit_item =
                MenuItem::with_id(app, "quit", "Quit J.A.R.V.I.S.", true, None::<&str>)?;
            let menu = Menu::with_items(app, &[&show_item, &quit_item])?;

            let mut tray_builder = TrayIconBuilder::with_id("jarvis-tray")
                .menu(&menu)
                .tooltip("J.A.R.V.I.S.")
                .show_menu_on_left_click(false)
                .on_menu_event(|app, event| match event.id.as_ref() {
                    "show" => show_main_window(app),
                    "quit" => {
                        shutdown_backend(&app.state::<BackendState>());
                        app.exit(0);
                    }
                    _ => {}
                })
                .on_tray_icon_event(|tray, event| {
                    if let TrayIconEvent::Click {
                        button: MouseButton::Left,
                        button_state: MouseButtonState::Up,
                        ..
                    } = event
                    {
                        show_main_window(tray.app_handle());
                    }
                });

            if let Some(icon) = app.default_window_icon().cloned() {
                tray_builder = tray_builder.icon(icon);
            }
            tray_builder.build(app)?;

            let owned_child = if !port_is_open(BACKEND_PORT) {
                let root = resolve_project_root();
                spawn_backend(&root)
            } else {
                None
            };

            if owned_child.is_some() {
                if let Ok(mut guard) = app.state::<BackendState>().0.lock() {
                    *guard = owned_child;
                }
            }

            let handle = app.handle().clone();
            std::thread::spawn(move || {
                let start = Instant::now();
                let timeout = Duration::from_secs(20);
                while !port_is_open(BACKEND_PORT) {
                    if start.elapsed() >= timeout {
                        eprintln!(
                            "[JARVIS Desktop] Timed out waiting for backend on port {BACKEND_PORT}"
                        );
                        return;
                    }
                    std::thread::sleep(Duration::from_millis(100));
                }

                if let Some(window) = handle.get_webview_window("main") {
                    if let Ok(url) = BACKEND_URL.parse() {
                        let _ = window.navigate(url);
                    }
                }
            });

            Ok(())
        })
        .on_window_event(|window, event| {
            if let WindowEvent::CloseRequested { api, .. } = event {
                api.prevent_close();
                let _ = window.hide();
            }
        })
        .build(tauri::generate_context!())
        .expect("error while building J.A.R.V.I.S. desktop application");

    app.run(|app_handle, event| match event {
        RunEvent::ExitRequested { .. } | RunEvent::Exit => {
            shutdown_backend(&app_handle.state::<BackendState>());
        }
        _ => {}
    });
}
