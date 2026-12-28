import "dotenv/config";
import bcrypt from "bcryptjs";
import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();

/**
 * Creates the first (and, for an internal single-team tool, probably only)
 * admin login. Run with `npm run seed`. Reads ADMIN_EMAIL/ADMIN_PASSWORD
 * from the environment so the password never has to live in this file.
 */
async function main() {
  const email = process.env.ADMIN_EMAIL;
  const password = process.env.ADMIN_PASSWORD;
  if (!email || !password) {
    throw new Error(
      "Set ADMIN_EMAIL and ADMIN_PASSWORD env vars before running the seed, e.g.:\n" +
        "  ADMIN_EMAIL=you@yourdomain.com ADMIN_PASSWORD=choose-a-strong-one npm run seed"
    );
  }
  const passwordHash = await bcrypt.hash(password, 12);
  const user = await prisma.user.upsert({
    where: { email },
    create: { email, passwordHash, role: "ADMIN" },
    update: { passwordHash },
  });
  console.log(`Admin user ready: ${user.email}`);
}

main()
  .catch((err) => {
    console.error(err);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
