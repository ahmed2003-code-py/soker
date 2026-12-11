// يحوّل الجلسة و next/cache لبدائل اختبار (لتشغيل الإجراءات الحقيقية خارج Next)
const Module = require("module");
const path = require("path");
const orig = Module._resolveFilename;
Module._resolveFilename = function (request, ...rest) {
  if (request === "next/cache") return path.join(__dirname, "next-cache.cjs");
  if (request === "@/lib/session") return path.join(__dirname, "session.cjs");
  return orig.call(this, request, ...rest);
};
