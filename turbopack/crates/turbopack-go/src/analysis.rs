//! Cached Go syntax queries. Frameworks interpret declarations and generate their own entrypoints.
use std::{io::Read, sync::atomic::Ordering};

use anyhow::{Context, Result, ensure};
use bincode::{Decode, Encode};
use serde::Deserialize;
use sha2::{Digest, Sha256};
use turbo_rcstr::{RcStr, rcstr};
use turbo_tasks::{
    Completion, ResolvedVc, Vc, resolve_strongly_consistent_and_take_and_apply_effects,
};
use turbo_tasks_fs::{
    DiskFileSystem, File, FileContent, FileSystem, FileSystemPath, Permissions, to_sys_path,
};

use crate::{GO_ACTIONS, GoBuildSession, GoSourceSet, process};

#[turbo_tasks::value(shared)]
#[derive(Clone, Debug, Deserialize)]
pub struct GoDeclarations {
    /// All package-level functions, including unexported names such as `main`. Methods are
    /// excluded.
    pub functions: Vec<RcStr>,
    /// Parsing errors are retained without preventing the compiler from emitting its normal
    /// diagnostics. Callers can still generate an entrypoint from valid declarations.
    pub syntax_errors: Vec<RcStr>,
}

/// A host tool built from one embedded Go source. It reads a source set as JSON on stdin and
/// writes its result as JSON on stdout.
#[turbo_tasks::task_input]
#[derive(Clone, Copy, Debug, Hash, PartialEq, Eq, Encode, Decode)]
pub(crate) enum GoHostTool {
    /// `declarations.go`, for [`go_declarations`].
    Declarations,
    /// `exports.go`, for [`go_exports`](crate::go_exports).
    Exports,
}

impl GoHostTool {
    fn source(self) -> &'static str {
        match self {
            Self::Declarations => include_str!("declarations.go"),
            Self::Exports => include_str!("exports.go"),
        }
    }

    /// The name of its executable, its temporary directory and its cache entry.
    fn name(self) -> &'static str {
        match self {
            Self::Declarations => "parser",
            Self::Exports => "exports",
        }
    }

    /// The tool's name in its errors.
    fn label(self) -> &'static str {
        match self {
            Self::Declarations => "Go parser",
            Self::Exports => "Go exports scanner",
        }
    }
}

#[turbo_tasks::function]
pub async fn go_declarations(
    sources: ResolvedVc<GoSourceSet>,
    host_session: ResolvedVc<GoBuildSession>,
) -> Result<Vc<GoDeclarations>> {
    let stdout = run_host_tool(sources, host_session, GoHostTool::Declarations).await?;
    Ok(serde_json::from_slice::<GoDeclarations>(&stdout)?.cell())
}

/// Run `tool` with the files of `sources` and return its output. Call it from the task that
/// caches the parsed result.
pub(crate) async fn run_host_tool(
    sources: ResolvedVc<GoSourceSet>,
    host_session: ResolvedVc<GoBuildSession>,
    tool: GoHostTool,
) -> Result<Vec<u8>> {
    let session_failure = Completion::session_dependent().to_resolved().await?;
    let executable = create_host_tool_operation(host_session, tool)
        .read_strongly_consistent()
        .await?;
    let path = to_sys_path((*executable).clone())
        .await?
        .with_context(|| format!("{} requires a disk filesystem", tool.label()))?;
    let go_context = &host_session.await?.go_context;
    let input = serde_json::to_vec(&sources.await?.files)?;
    let report = match go_context
        .run_executable_with_input(&path, &[], Some(&input))
        .await
    {
        Ok(report) => report,
        Err(error) => {
            session_failure.await?;
            return Err(error);
        }
    };
    if !report.status.success() {
        session_failure.await?;
        anyhow::bail!("{}", String::from_utf8_lossy(&report.stderr));
    }
    Ok(report.stdout)
}

// Write the cached executable through filesystem effects, then apply them before a query
// runs it. Content addressing lets every source set reuse the same host tool on disk.
#[turbo_tasks::function(operation, root)]
async fn emit_host_tool_operation(
    host_session: ResolvedVc<GoBuildSession>,
    tool: GoHostTool,
) -> Result<Vc<FileSystemPath>> {
    let executable = host_tool(*host_session, tool).await?;
    let go_context = &host_session.await?.go_context;
    let mut bytes = Vec::new();
    executable.read().read_to_end(&mut bytes)?;
    let digest = Sha256::digest(&bytes);
    let fs = DiskFileSystem::new(
        rcstr!("Go analysis output"),
        Vc::cell(go_context.cache.clone()),
    );
    let path = fs.root().owned().await?.join(&format!(
        "turbopack-go/{}-{digest:x}{}",
        tool.name(),
        go_context.exe_suffix
    ))?;
    path.write(FileContent::Content((*executable).clone()).cell())
        .as_side_effect()
        .await?;
    Ok(path.cell())
}

#[turbo_tasks::function(operation, root, session_dependent)]
async fn create_host_tool_operation(
    host_session: ResolvedVc<GoBuildSession>,
    tool: GoHostTool,
) -> Result<Vc<FileSystemPath>> {
    let path = resolve_strongly_consistent_and_take_and_apply_effects(emit_host_tool_operation(
        host_session,
        tool,
    ))
    .await?;
    Ok(*path)
}

// Only immutable SDK files and this crate's embedded source are compiler inputs. This tool
// does not import application packages or execute application code. One tool serves every
// source set for this host session, independently of its project/module configuration.
#[turbo_tasks::function]
async fn host_tool(host_session: ResolvedVc<GoBuildSession>, tool: GoHostTool) -> Result<Vc<File>> {
    let session_failure = Completion::session_dependent().to_resolved().await?;
    let go_context = &host_session.await?.go_context;
    let _permit = tokio::select! {
        permit = GO_ACTIONS.acquire() => permit?,
        _ = go_context.cancelled() => {
            session_failure.await?;
            anyhow::bail!("Go analysis cancelled");
        },
    };
    let temp = tempfile::Builder::new()
        .prefix(&format!("turbopack-go-{}-", tool.name()))
        .tempdir()?;
    let source = temp.path().join("main.go");
    let executable = temp
        .path()
        .join(format!("{}{}", tool.name(), go_context.exe_suffix));
    std::fs::write(&source, tool.source())?;
    let mut command = go_context.command(temp.path());
    command
        .env("GO111MODULE", "off")
        .args(["build", "-trimpath", "-o"])
        .arg(&executable)
        .arg(&source);
    go_context
        .cancellation
        .builds
        .fetch_add(1, Ordering::Relaxed);
    let report = match process::output(command, &go_context.cancellation.token).await {
        Ok(report) => report,
        Err(error) => {
            session_failure.await?;
            return Err(error);
        }
    };
    if !report.status.success() {
        session_failure.await?;
    }
    ensure!(
        report.status.success(),
        "{}",
        String::from_utf8_lossy(&report.stderr)
    );
    Ok(
        File::from(std::fs::read(executable).with_context(|| format!("reading {}", tool.label()))?)
            .with_permissions(Permissions::Executable)
            .cell(),
    )
}
