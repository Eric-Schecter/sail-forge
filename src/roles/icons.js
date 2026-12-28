import {icon as shared} from '../design/icons.js'
const studio={
  external:'M14 4h6v6m0-6L10 14m0-9H5a1 1 0 0 0-1 1v13a1 1 0 0 0 1 1h13a1 1 0 0 0 1-1v-5',
  trash:'M3 6h18M9 6V3h6v3m-9 0 1 14h10l1-14m-8 4v6m4-6v6',
  "volume":"m12 2 9 5v10l-9 5-9-5V7l9-5Zm0 20V12M3 7l9 5 9-5",
  "flow": "m2 7 10-5 10 5-10 5L2 7Zm0 5 10 5 10-5M2 17l10 5 10-5",
  "playFlow":"M6 4v16l13-8z",
  "pauseFlow":"M8 5v14M16 5v14",
  "flowBack":"M5 5v14M19 5 8 12l11 7Z",
  "flowForward":"M19 5v14M5 5l11 7-11 7Z",
  "replayFlow":"M3 5v6h6M3.5 10a9 9 0 1 1 .6 7.4",
  "down": "m6 9 6 6 6-6",
  "info": "M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0ZM12 11v5m0-9v.35",
  "compare": "M3 5h7v14H3zm11 0h7v14h-7Z",
  "gear": "M10 3h4l.5 2a8 8 0 0 1 2 1.2l2.2-.6 2 3.5-1.5 1.5a8 8 0 0 1 0 2.8l1.5 1.5-2 3.5-2.2-.6a8 8 0 0 1-2 1.2L14 21h-4l-.5-2a8 8 0 0 1-2-1.2l-2.2.6-2-3.5 1.5-1.5a8 8 0 0 1 0-2.8L3.3 9.1l2-3.5 2.2.6A8 8 0 0 1 9.5 5ZM15 12a3 3 0 1 1-6 0 3 3 0 1 1 6 0Z",
  "book": "M12 6C8 3 5 4 2 4v14c4-1 7-1 10 2 3-3 6-3 10-2V4c-4-1-7-1-10 2Zm0 0v14"
}
export const icon=key=>studio[key]?'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="'+studio[key]+'"/></svg>':shared(key)
