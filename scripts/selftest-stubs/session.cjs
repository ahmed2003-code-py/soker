const { PrismaClient } = require("@prisma/client");
const p = new PrismaClient();
async function المستخدم_الحالي() {
  const u = await p.user.findUniqueOrThrow({ where: { username: "ahmed" } });
  return { id: u.id, name: u.name, username: u.username, role: u.role, mustChangePassword: false };
}
exports.المستخدم_الحالي = المستخدم_الحالي;
exports.اطلب_المستخدم = المستخدم_الحالي;
