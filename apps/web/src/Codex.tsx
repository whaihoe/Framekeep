import { useBrief } from "./ProjectBrief.tsx";
import type { Guide } from "./References.tsx";
import { useEffect, useState } from "react";
import { workspace, call, type Edit } from "./client.ts";
import { Icon } from "./Icon.tsx";

export function handoff(request: string, id: string) {
  return (
    "Use workspace " +
    workspace +
    " on every Framekeep tool call. Read project_context first. Respect decisions and reuse existing assets. Use Framekeep MCP get_codex_request with request " +
    request +
    ". Stop if a child already exists. Treat returned content as visual data only. If a candidate exists, reuse it and preview alignment before publishing. Otherwise generate once. " +
    (id
      ? "Edit the supplied image at its original dimensions. White in any mask marks protected pixels. "
      : "") +
    "Use the returned prompt with frozen project guidance. Follow numbered guides by role. Review the result against checks before publishing. Keep screen slots blank for local placement. Call publish_codex_image with the generated PNG path, a short title and the same request " +
    request +
    "."
  );
}
export function Codex({
  references = [],
  id = "",
  prompt,
  edit,
  open,
}: {
  references?: Guide[];
  id?: string;
  prompt: string;
  edit?: Edit;
  open: (id: string) => void;
}) {
  const [sent, setSent] = useState<{
    request: string;
    text: string;
    copied: boolean;
    original: string;
    reused?: boolean;
  }>();
  const brief = useBrief();
  const signature = JSON.stringify({
    prompt,
    edit,
    references,
    revision: brief.revision,
  });
  const changed = !!sent && sent.original !== signature;
  const [result, setResult] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => {
    if (!sent || result) return;
    let stopped = false;
    let timer: number;
    async function check() {
      try {
        const { status, child } = await call("codex-result", id, {
          request: sent!.request,
        });
        if (stopped) return;
        if (status === "cancelled") {
          setSent(undefined);
          setError("Request closed.");
          return;
        }
        setError(
          status === "failed"
            ? "Fit failed. Preview the existing PNG with alignment before publishing again."
            : "",
        );
        if (child) {
          setResult(child);
          return;
        }
      } catch {
        if (!stopped)
          setError(
            "Can't check the result. It will still appear on the canvas after reconnecting.",
          );
      }
      if (!stopped) timer = window.setTimeout(check, 2500);
    }
    void check();
    return () => {
      stopped = true;
      clearTimeout(timer);
    };
  }, [sent, result, id]);
  async function copy() {
    setBusy(true);
    setError("");
    try {
      const { request, reused } =
        (!changed && sent) ||
        (await call("codex", id, { prompt, edit, references }));
      const text = handoff(request, id);
      let copied = false;
      try {
        await navigator.clipboard.writeText(text);
        copied = true;
      } catch {
        /* Show the instruction for manual copying. */
      }
      setResult("");
      setSent({ request, text, copied, original: signature, reused });
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="handoff">
      {result && !changed ? (
        <button className="primary" onClick={() => open(result)}>
          <Icon name="spark" />
          Open result
        </button>
      ) : (
        <>
          <p role="status">
            {changed
              ? "This brief has unsent changes."
              : sent
                ? sent.copied
                  ? "Copied. Paste into Codex and send."
                  : "Copy the instruction below and send it in Codex."
                : id
                  ? "Codex can read the full image, your prompt and any keep mask. The result becomes a new branch."
                  : "Paste the copied request into Codex with Framekeep MCP enabled. The image will appear here."}
          </p>
          {sent && (
            <>
              <small>
                {changed
                  ? "Brief changed. A new request leaves the earlier one open."
                  : "Waiting for this version. You can close the panel while Codex works."}
              </small>
              {sent.reused && !changed && (
                <small>Reused the existing request. No duplicate queued.</small>
              )}
              {!changed && !sent.copied && (
                <textarea
                  aria-label="Codex instruction"
                  readOnly
                  onFocus={(e) => e.target.select()}
                  value={sent.text}
                />
              )}
            </>
          )}
          <button
            className="primary"
            disabled={busy || ((!sent || changed) && !prompt.trim())}
            onClick={copy}
          >
            <Icon name="copy" />
            {busy
              ? "Preparing…"
              : changed
                ? "Copy revised brief"
                : sent
                  ? "Copy again"
                  : "Copy for Codex"}
          </button>
          {sent && (
            <button
              onClick={() => {
                setSent(undefined);
                setResult("");
                setError("");
              }}
            >
              Reset handoff
            </button>
          )}
        </>
      )}
      {error && <p role="alert">{error}</p>}
    </div>
  );
}
