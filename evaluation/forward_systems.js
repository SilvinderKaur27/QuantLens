// Forward-only systems added after the protocol freeze (see docs/PROTOCOL_AMENDMENT.md).
// Registered here so the frozen evaluation/systems.js stays unchanged.
const { SYSTEMS } = require("./systems");

// S3 without the fundamentals agent: the like-for-like comparison with S2 (numbers + news).
SYSTEMS["S3-nf"] = { kind: "agents", include: { fundamental: false }, conflicts: true, forwardOnly: true };

module.exports = { SYSTEMS };
