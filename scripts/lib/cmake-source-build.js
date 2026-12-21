// Builds a CMake project from a pinned git tag, for targets with no prebuilt
// release asset (Linux arm64). The checkout and build tree are cached per tag
// under ~/.cache/openwhispr/source-builds, so a second run only relinks.
const { execFileSync } = require("child_process");
const fs = require("fs");
const os = require("os");
const path = require("path");

const CACHE_ROOT =
  process.env.OPENWHISPR_SOURCE_BUILD_CACHE ||
  path.join(os.homedir(), ".cache", "openwhispr", "source-builds");

function run(command, args, cwd) {
  console.log(`  $ ${command} ${args.join(" ")}`);
  execFileSync(command, args, { cwd, stdio: "inherit" });
}

function hasCommand(command) {
  try {
    execFileSync(command, ["--version"], { stdio: "ignore" });
    return true;
  } catch {
    return false;
  }
}

/**
 * Clones `repo` at `tag` (shallow) and builds `targets` with CMake in Release.
 * Returns the build directory; the caller picks the files it ships from it.
 */
function buildCmakeProject({ name, repo, tag, cmakeArgs = [], targets = [] }) {
  for (const tool of ["git", "cmake"]) {
    if (!hasCommand(tool)) {
      throw new Error(`${tool} is required to build ${name} from source`);
    }
  }

  const workDir = path.join(CACHE_ROOT, `${name}-${tag}`);
  const srcDir = path.join(workDir, "src");
  const buildDir = path.join(workDir, "build");
  fs.mkdirSync(workDir, { recursive: true });

  if (!fs.existsSync(path.join(srcDir, "CMakeLists.txt"))) {
    fs.rmSync(srcDir, { recursive: true, force: true });
    run("git", [
      "clone",
      "--depth",
      "1",
      "--branch",
      tag,
      `https://github.com/${repo}.git`,
      srcDir,
    ]);
  }

  const generator = hasCommand("ninja") ? ["-G", "Ninja"] : [];
  run(
    "cmake",
    ["-S", srcDir, "-B", buildDir, ...generator, "-DCMAKE_BUILD_TYPE=Release", ...cmakeArgs],
    workDir
  );

  const jobs = String(Math.max(1, os.cpus().length));
  const targetArgs = targets.flatMap((target) => ["--target", target]);
  run("cmake", ["--build", buildDir, "--config", "Release", "-j", jobs, ...targetArgs], workDir);

  return buildDir;
}

module.exports = { buildCmakeProject, CACHE_ROOT };
