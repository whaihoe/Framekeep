# Interface design

Give the images the most space and the strongest color. Every visible word should identify something, explain a consequence or help someone act.

![Framekeep canvas](canvas.png)

## The resting canvas

- Show the project or app name once. Each image gets a short, meaningful name. Let edges explain ancestry. Omit sequence numbers, source labels, promotional copy, decorative badges, subtitles and persistent gesture hints.
- Use one upright system typeface. Set image names at 14 px at normal zoom and the heading at 21 px. No italics, ornamental uppercase labels or tiny metadata.
- Use a near-white background, a faint grid, fine gray connections and white image surfaces. Reserve a dark outline for focus and selection. Keep texture and shadows subtle.
- Keep zoom and fit together. Give every icon a keyboard focus state and accessible name. Preserve library attribution. Keep targets at least 40 CSS pixels and increase to 44 for touch where space permits.
- On a wide canvas, read from left to right. On phones, place the inputs side by side above the result. Use fit on first open. Never rearrange a saved layout just because the viewport changed.

## Reveal controls when needed

| Context | Visible actions | What stays tucked away |
| --- | --- | --- |
| Empty project | Upload, Generate | Editing tools until an image exists |
| One selection | Edit, Place, Export | Prompt history and settings under Details |
| Editing | Keep or Replace, brush size, undo, Apply | Model choice inside generation settings |
| Two selections | Merge | Mask order and seam controls inside the merge preview |
| Placing an upload | Transform handles, Apply, Cancel | Perspective and lighting options under Adjust |
| Job running | Progress on the pending image, Cancel | Technical logs |
| Failure | Specific cause and recovery action | Stack traces |

These states guide future implementation. Use one contextual toolbar on desktop and a bottom sheet on phones. Let Escape dismiss temporary controls and restore focus. Keep the graph visible when opening a preview. For an overlap, ask “Which image goes on top?” and show both thumbnails. For paid edits, show provider, estimated spend when available and which files will leave the device before submission.

## Review each change

Check the empty, selected, busy and failed states at 390 and 1280 px. Remove text that repeats a nearby image, control or line. Verify keyboard navigation, accessible tooltips, 4.5:1 text contrast and a shape or label alongside any color-coded state. A screen reader should be able to identify each image and its parents without tracing the lines.
