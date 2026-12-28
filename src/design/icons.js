const icons={
  star:'M10 2q.8 7.2 8 8-7.2.8-8 8-.8-7.2-8-8 7.2-.8 8-8ZM18 14q.4 3.6 4 4-3.6.4-4 4-.4-3.6-4-4 3.6-.4 4-4ZM20 2v4M18 4h4',
  save:'M4 3h12l5 5v13H3V3ZM7 3v6h9V3M7 21v-8h10v8',
  folder:'M3 19V5h7l2 3h8v3M3 19l3-8h16l-3 8Z',
  download:'M4 16v4h16v-4M12 3v12m-5-5 5 5 5-5',
  undo:'M9 5 3 11l6 6M4 11h11q6 0 6 6v1',
  redo:'M15 5l6 6-6 6m5-6H9q-6 0-6 6v1',
  cube:'M12 2 3 7v10l9 5 9-5V7ZM3 7l9 5 9-5m-9 5v10',
  fit:'M3 9V3h6m6 0h6v6m0 6v6h-6m-6 0H3v-6',
  minus:'M5 12h14',plus:'M5 12h14M12 5v14',x:'M5 5l14 14M19 5 5 19',
  shuffle:'M3 5h3c5 0 7 14 12 14h3m-3-3 3 3-3 3M3 19h3c5 0 7-14 12-14h3m-3-3 3 3-3 3',
  tune:'M4 7h5m5 0h6M4 17h9m5 0h2M9 7a2.5 2.5 0 1 0 5 0 2.5 2.5 0 1 0-5 0M13 17a2.5 2.5 0 1 0 5 0 2.5 2.5 0 1 0-5 0',
  image:'M3 4h18v16H3ZM3 16l6-6 6 6 2-2 4 4M15 9a1.4 1.4 0 1 0 2.8 0 1.4 1.4 0 1 0-2.8 0',
  dice:'M9 2l13 7-7 13L2 15ZM9.5 7h.1m2.4 5h.1m2.4 5h.1M7 14.5h.1M17 9.5h.1',
  mouse:'M6 10Q6 3 12 3t6 7v4q0 7-6 7t-6-7ZM12 7v3',
  lock:'M5 10h14v11H5ZM8 10V7a4 4 0 0 1 8 0v3m-4 4v3',
  check:'M4 11l5 5 11-11'
}
export const icon=key=>'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="'+icons[key]+'"/></svg>'
