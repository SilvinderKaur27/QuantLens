const Ajv = require("ajv");
const ajv = new Ajv({ allErrors: true, strict: false });

function compile(schema) {
  const fn = ajv.compile(schema);
  return (data) => {
    const ok = fn(data);
    return { ok, errors: ok ? [] : fn.errors.map((e) => `${e.instancePath || "/"} ${e.message}`) };
  };
}
module.exports = { compile };
