import { spawn } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

const repositoryRoot = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "..",
);
const demoPort = 8788;
const apiBase = `http://127.0.0.1:${demoPort}`;
const detached = process.platform !== "win32";
const children = new Set();
let stopping = false;

function start(command, args, extraEnvironment = {}) {
  const child = spawn(command, args, {
    cwd: repositoryRoot,
    env: { ...process.env, ...extraEnvironment },
    stdio: "inherit",
    detached,
  });
  children.add(child);
  child.on("exit", () => children.delete(child));
  child.on("error", (error) => {
    console.error(`无法启动 ${command}: ${error.message}`);
    if (!stopping) {
      shutdown(1);
    }
  });
  return child;
}

function terminate(child, signal) {
  if (child.exitCode !== null) {
    return;
  }
  try {
    if (detached && child.pid) {
      process.kill(-child.pid, signal);
    } else {
      child.kill(signal);
    }
  } catch {
    // The process may have exited between the state check and the signal.
  }
}

function shutdown(code) {
  if (stopping) {
    return;
  }
  stopping = true;
  for (const child of children) {
    terminate(child, "SIGTERM");
  }
  setTimeout(() => {
    for (const child of children) {
      terminate(child, "SIGKILL");
    }
    process.exit(code);
  }, 1_500);
}

process.once("SIGINT", () => shutdown(0));
process.once("SIGTERM", () => shutdown(0));
process.once("SIGHUP", () => shutdown(0));
process.once("exit", () => {
  for (const child of children) {
    if (!child.pid || child.exitCode !== null) {
      continue;
    }
    try {
      if (detached) {
        process.kill(-child.pid, "SIGKILL");
      } else {
        child.kill("SIGKILL");
      }
    } catch {
      // The child may already have exited while the parent was stopping.
    }
  }
});

const demo = start(process.execPath, [
  path.join(repositoryRoot, "scripts", "demo-server.mjs"),
  "--api-only",
  "--port",
  String(demoPort),
]);
demo.on("exit", (code) => {
  if (!stopping) {
    console.error(`demo API 已退出（${code ?? "signal"}）`);
    shutdown(code ?? 1);
  }
});

async function waitForDemo() {
  for (let attempt = 0; attempt < 50; attempt += 1) {
    if (demo.exitCode !== null) {
      throw new Error("demo API 启动失败");
    }
    try {
      const response = await fetch(`${apiBase}/api/catalog`);
      if (response.ok) {
        return;
      }
    } catch {
      // The demo server may still be binding its port.
    }
    await new Promise((resolve) => setTimeout(resolve, 200));
  }
  throw new Error("等待 demo API 超时");
}

try {
  await waitForDemo();
  const next = start(
    process.execPath,
    [
      path.join(repositoryRoot, "node_modules", "next", "dist", "bin", "next"),
      "dev",
      ...process.argv.slice(2),
    ],
    { NEXT_PUBLIC_API_BASE: apiBase },
  );
  next.on("exit", (code) => {
    if (!stopping) {
      shutdown(code ?? 0);
    }
  });
} catch (error) {
  console.error(error instanceof Error ? error.message : error);
  shutdown(1);
}
