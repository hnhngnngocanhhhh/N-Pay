import { spawn } from "node:child_process";
import { createRequire } from "node:module";
import { dirname, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { doctor, root } from "./doctor.mjs";

export async function startDevelopment({ webPort = 5173 } = {}) {
  if (!(await doctor())) return null;
  const require = createRequire(import.meta.url);
  const vite = resolve(
    dirname(require.resolve("vite/package.json")),
    "bin/vite.js",
  );
  const children = [];
  let stopping = false;
  function stop(code = 0) {
    if (stopping) return;
    stopping = true;
    process.exitCode = code;
    process.off("SIGINT", onSignal);
    process.off("SIGTERM", onSignal);
    for (const child of children)
      if (child.exitCode === null) child.kill("SIGTERM");
  }
  function start(args, cwd) {
    const child = spawn(process.execPath, args, {
      cwd: resolve(root, cwd),
      stdio: "inherit",
      windowsHide: true,
    });
    children.push(child);
    child.on("error", (error) => {
      console.error("Không thể khởi động dịch vụ:", error.message);
      stop(1);
    });
    child.on("exit", (code) => {
      if (!stopping) stop(code || 1);
    });
  }
  // Run the API directly so Ctrl+C shuts down the actual server on Windows too.
  start(["--env-file-if-exists=.env", "src/server.js"], "apps/api");
  start(
    [vite, "--host", "127.0.0.1", "--port", String(webPort), "--strictPort"],
    "apps/web",
  );
  console.log(
    `N-Pay: web http://127.0.0.1:${webPort} · API theo PORT (mặc định 3001). Ctrl+C để dừng cả hai.`,
  );
  function onSignal() {
    stop();
  }
  for (const signal of ["SIGINT", "SIGTERM"]) process.on(signal, onSignal);
  return { stop, children };
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(resolve(process.argv[1])).href
)
  if (!(await startDevelopment())) process.exitCode = 1;
