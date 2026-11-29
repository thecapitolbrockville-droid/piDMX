// "Share 3D walkthrough" in the 3D view writes a stand-alone page anyone can open on a phone.
// The builder is bundled here, so it can't copy its own code; it starts from this template instead
// (a copy of the Stage Builder prototype, kept in sync by tools/port-stage-builder.mjs).
(window as unknown as { PIDMX_WALKTHROUGH_TEMPLATE?: string }).PIDMX_WALKTHROUGH_TEMPLATE = './walkthrough-template.html';
export {};
