import { useEffect, useRef, useState } from "react";
import { ChevronLeft, ChevronRight, Pause, Play } from "lucide-react";
import type { Fixture } from "glitchmuseum-core";

export function Replay({ fixture }: { fixture: Fixture }) {
  const [index, setIndex] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [speed, setSpeed] = useState(1);
  const timeline = useRef<HTMLOListElement>(null);
  const selected = useRef<HTMLButtonElement>(null);
  const last = fixture.events.length - 1;
  const event = fixture.events[index]!;

  useEffect(() => {
    const list = timeline.current;
    const row = selected.current;
    if (!list || !row) return;
    const top = list.getBoundingClientRect().top + list.clientTop;
    const bottom = top + list.clientHeight;
    const bounds = row.getBoundingClientRect();
    if (bounds.top < top) list.scrollTop += bounds.top - top;
    else if (bounds.bottom > bottom) list.scrollTop += bounds.bottom - bottom;
  }, [index, fixture]);

  useEffect(() => {
    if (!playing) return;
    const timer = window.setTimeout(() => {
      if (index < last) setIndex(index + 1);
      if (index >= last - 1) setPlaying(false);
    }, 1400 / speed);
    return () => window.clearTimeout(timer);
  }, [index, last, playing, speed]);

  function go(next: number) {
    setPlaying(false);
    setIndex(next);
  }

  return (
    <div className="replay">
      <div className="replay-controls">
        <button
          className="icon-button"
          disabled={index === 0}
          onClick={() => go(index - 1)}
          aria-label="Previous event"
        >
          <ChevronLeft size={20} />
        </button>
        <button
          className="button subtle"
          onClick={() => {
            if (!playing && index === last) setIndex(0);
            setPlaying(!playing);
          }}
        >
          {playing ? <Pause size={17} /> : <Play size={17} />}
          {playing ? "Pause" : "Play"}
        </button>
        <button
          className="icon-button"
          disabled={index === last}
          onClick={() => go(index + 1)}
          aria-label="Next event"
        >
          <ChevronRight size={20} />
        </button>
        <input
          type="range"
          min={0}
          max={last}
          value={index}
          onChange={(e) => go(Number(e.target.value))}
          aria-label="Event position"
          aria-valuetext={"Event " + (index + 1) + " of " + (last + 1)}
        />
        <label className="speed">
          Speed
          <select
            value={speed}
            onChange={(e) => setSpeed(Number(e.target.value))}
          >
            <option value={0.5}>0.5×</option>
            <option value={1}>1×</option>
            <option value={2}>2×</option>
          </select>
        </label>
      </div>
      <div className="replay-body">
        <ol className="timeline" ref={timeline}>
          {fixture.events.map((item, position) => (
            <li key={item.id}>
              <button
                ref={position === index ? selected : null}
                onClick={() => go(position)}
                aria-current={position === index ? "step" : undefined}
                className={item.critical ? "critical-event" : ""}
              >
                <span className="event-number">
                  {String(position + 1).padStart(2, "0")}
                </span>
                <span>
                  {item.type.replaceAll("_", " ")}
                  <small>{item.description}</small>
                </span>
                {item.critical && (
                  <span
                    className="event-marker"
                    title="Critical event"
                    aria-label="Critical event"
                  />
                )}
              </button>
            </li>
          ))}
        </ol>
        <div className="inspector">
          <div className="evidence-label">Evidence inspector</div>
          <h3>{event.description}</h3>
          <p>
            {event.actor}
            {event.timestamp && " · " + event.timestamp}
          </p>
          <pre className="code-block">
            <code>{JSON.stringify(event, null, 2)}</code>
          </pre>
          <details>
            <summary>Initial and final state</summary>
            <pre className="code-block">
              {JSON.stringify(
                { initial: fixture.initialState, final: fixture.finalState },
                null,
                2,
              )}
            </pre>
          </details>
        </div>
      </div>
    </div>
  );
}
