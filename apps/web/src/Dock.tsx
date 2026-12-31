import React, { useState, useEffect } from "react";
import { Panel, useNodes, useReactFlow, useViewport } from "@xyflow/react";
import { Icon } from "./Icon.tsx";
export function useHand(enabled: boolean) {
  const [hand, setHand] = useState(false);
  const [space, hold] = useState(false);
  useEffect(() => {
    if (!enabled) {
      hold(false);
      return;
    }
    const release = () => hold(false);
    const down = (event: KeyboardEvent) => {
      if (
        event.altKey ||
        event.metaKey ||
        event.ctrlKey ||
        (event.target instanceof HTMLElement &&
          event.target.closest(
            "input,textarea,select,[contenteditable],dialog",
          ))
      )
        return;
      if (
        event.code === "Space" &&
        !(
          event.target instanceof HTMLButtonElement &&
          event.target.matches(":focus-visible")
        )
      ) {
        event.preventDefault();
        hold(true);
      }
      if (event.code === "KeyH") setHand(true);
      if (event.code === "KeyV") setHand(false);
    };
    const up = (e: KeyboardEvent) => {
      if (e.code === "Space") release();
    };
    window.addEventListener("keydown", down);
    window.addEventListener("keyup", up);
    window.addEventListener("blur", release);
    return () => {
      window.removeEventListener("keydown", down);
      window.removeEventListener("keyup", up);
      window.removeEventListener("blur", release);
    };
  }, [enabled]);
  return { hand: hand || space, setHand };
}
export function Dock({
  guide,
  combine,
  hand,
  setHand,
  padding,
}: {
  hand: boolean;
  setHand: (value: boolean) => void;
  padding: number;
  guide?: (ids: string[]) => void;
  combine?: (a: string, b: string) => void;
}) {
  const { zoom } = useViewport();
  const picked = useNodes().filter((n) => n.selected);
  const flow = useReactFlow();
  return (
    <Panel
      position="bottom-center"
      className="dock"
      role="toolbar"
      aria-label="Canvas tools"
    >
      <button
        title="Select (V)"
        aria-label="Select"
        aria-pressed={!hand}
        onClick={() => setHand(false)}
      >
        <Icon name="cross" />
      </button>
      <button
        title="Hand (H) · Hold Space to pan"
        aria-label="Hand"
        aria-pressed={hand}
        onClick={() => setHand(true)}
      >
        <Icon name="hand" />
      </button>
      {combine && picked.length === 2 && !hand && (
        <button
          className="combine"
          onClick={() => combine(picked[0].id, picked[1].id)}
        >
          Combine
        </button>
      )}
      {guide && picked.length > 0 && !hand && (
        <button
          className="guideAction"
          disabled={picked.length > 5}
          title="Use up to five images as references"
          onClick={() => guide(picked.map((n) => n.id))}
        >
          {picked.length > 5 ? "Pick up to 5" : "Use as references"}
        </button>
      )}
      <i />
      <button
        title="Zoom out"
        aria-label="Zoom out"
        onClick={() => flow.zoomOut()}
      >
        −
      </button>
      <button
        title="Actual size"
        className="percent"
        onClick={() => flow.zoomTo(1)}
      >
        {Math.round(zoom * 100)}%
      </button>
      <button
        title="Zoom in"
        aria-label="Zoom in"
        onClick={() => flow.zoomIn()}
      >
        +
      </button>
      <button
        title="Fit canvas"
        aria-label="Fit canvas"
        onClick={() => flow.fitView({ padding, maxZoom: 1.2 })}
      >
        <Icon name="fit" />
      </button>
    </Panel>
  );
}
