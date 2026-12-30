import React from "react";
const paths = {
  cross: "M12 2V9M12 15V22M2 12H9M15 12H22M12 12h.01",
  hand: "M6 13V6a1.5 1.5 0 0 1 3 0v5-7a1.5 1.5 0 0 1 3 0v7-6a1.5 1.5 0 0 1 3 0v6-4a1.5 1.5 0 0 1 3 0v7c0 5-2 8-6 8H10c-2 0-3-1-4-3l-4-6q0-3 2-2Z",
  fit: "M3 9V4H9M15 4H21V9M21 15V20H15M9 20H3V15",
  mark: "M3 8 12 3 21 8 12 13Z M3 12 12 17 21 12 M3 16 12 21 21 16",
  spark: "M10 4Q10 12 2 13Q10 14 10 22Q11 14 19 13Q11 12 10 4Z M18 2V8M15 5H21",
  upload: "M4 15V20H20V15 M12 16V3M7 8L12 3 17 8",
  grid: "M3 3H10V10H3Z M14 3H21V10H14Z M3 14H10V21H3Z M14 14H21V21H14Z",
  tree: "M9 2H15V8H9Z M2 16H8V22H2Z M16 16H22V22H16Z M12 8V12M5 16V12H19V16",
  copy: "M8 8H20V21H8Z M4 16V3H16",
  edit: "M4 16L16 4Q17 3 18 4L20 6Q21 7 20 8L8 20 3 21Z M14 6L18 10",
};
export function Icon({ name }: { name: keyof typeof paths }) {
  return (
    <svg
      width="17"
      height="17"
      viewBox="0 0 24 24"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      fill="none"
      aria-hidden="true"
    >
      <path d={paths[name]} />
    </svg>
  );
}
