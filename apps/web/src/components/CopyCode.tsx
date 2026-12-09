import { useEffect, useRef, useState } from "react";
import { Check, Copy } from "lucide-react";

interface CopyCodeProps {
  code: string;
  label?: string;
  language?: string;
  compact?: boolean;
}

export function CopyCode({
  code,
  label,
  language,
  compact = false,
}: CopyCodeProps) {
  const [copied, setCopied] = useState(false);
  const [manual, setManual] = useState(false);
  const snippet = useRef<HTMLElement>(null);
  const timerRef = useRef<number | undefined>(undefined);

  useEffect(() => {
    return () => {
      if (timerRef.current !== undefined) {
        window.clearTimeout(timerRef.current);
      }
    };
  }, []);

  async function handleCopy() {
    setManual(false);
    try {
      let copiedText = false;
      try {
        if (navigator.clipboard?.writeText) {
          await navigator.clipboard.writeText(code);
          copiedText = true;
        }
      } catch {
        // A denied Clipboard API may still allow a user-initiated selection copy.
      }
      if (!copiedText && snippet.current) {
        const selection = window.getSelection();
        const range = document.createRange();
        range.selectNodeContents(snippet.current);
        selection?.removeAllRanges();
        selection?.addRange(range);
        copiedText = Boolean(selection && document.execCommand?.("copy"));
        if (copiedText) selection?.removeAllRanges();
      }
      if (!copiedText) throw new Error("Manual copy required");
      setCopied(true);
      if (timerRef.current !== undefined) window.clearTimeout(timerRef.current);
      timerRef.current = window.setTimeout(() => setCopied(false), 1800);
    } catch {
      setManual(true);
      setCopied(false);
    }
  }

  return (
    <div className={compact ? "copy-code copy-code-compact" : "copy-code"}>
      {(label || language) && (
        <div className="copy-code-bar">
          <span className="copy-code-meta">
            {label ?? language}
            {label && language ? ` · ${language}` : ""}
          </span>
          <button
            type="button"
            className="copy-code-btn"
            aria-label={copied ? "Copied to clipboard" : `Copy ${label ?? "snippet"}`}
            onClick={() => void handleCopy()}
          >
            {copied ? (
              <>
                <Check size={14} aria-hidden="true" /> Copied
              </>
            ) : (
              <>
                <Copy size={14} aria-hidden="true" /> Copy
              </>
            )}
          </button>
        </div>
      )}
      {manual && <span role="status">Select the snippet and use your device's Copy command.</span>}
      <div className="copy-code-body">
        <pre className="code-block" tabIndex={0}>
          <code ref={snippet}>{code}</code>
        </pre>
        {!label && !language && (
          <button
            type="button"
            className="copy-code-btn copy-code-float"
            aria-label={copied ? "Copied to clipboard" : "Copy command"}
            onClick={() => void handleCopy()}
          >
            {copied ? (
              <>
                <Check size={14} aria-hidden="true" /> Copied
              </>
            ) : (
              <>
                <Copy size={14} aria-hidden="true" /> Copy
              </>
            )}
          </button>
        )}
      </div>
    </div>
  );
}
