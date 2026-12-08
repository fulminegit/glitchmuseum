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
  const timerRef = useRef<number | undefined>(undefined);

  useEffect(() => {
    return () => {
      if (timerRef.current !== undefined) {
        window.clearTimeout(timerRef.current);
      }
    };
  }, []);

  async function handleCopy() {
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(code);
      } else {
        const area = document.createElement("textarea");
        area.value = code;
        area.setAttribute("readonly", "");
        area.style.position = "fixed";
        area.style.opacity = "0";
        document.body.appendChild(area);
        area.select();
        document.execCommand("copy");
        document.body.removeChild(area);
      }
      setCopied(true);
      if (timerRef.current !== undefined) window.clearTimeout(timerRef.current);
      timerRef.current = window.setTimeout(() => setCopied(false), 1800);
    } catch {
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
      <div className="copy-code-body">
        <pre className="code-block" tabIndex={0}>
          <code>{code}</code>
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
