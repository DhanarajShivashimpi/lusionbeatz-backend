import { db } from "./db";
import { users, samples } from "@shared/schema";
import bcrypt from "bcryptjs";

async function seed() {
  console.log("🌱 Seeding database...");

  // Create admin user
  const adminPassword = await bcrypt.hash("admin123", 10);
  const [admin] = await db.insert(users).values({
    name: "Admin User",
    email: "admin@lusionbeatz.com",
    password: adminPassword,
    role: "admin",
    verified: true,
    approvedCreator: true,
  }).returning();

  console.log("✅ Admin user created:", admin.email);

  // Create a regular user
  const userPassword = await bcrypt.hash("user123", 10);
  const [regularUser] = await db.insert(users).values({
    name: "Demo Creator",
    email: "creator@example.com",
    password: userPassword,
    role: "user",
    verified: true,
    approvedCreator: true,
  }).returning();

  console.log("✅ Demo creator created:", regularUser.email);

  // Create some sample loops
  const sampleLoops = [
    {
      title: "Epic Trap Beat",
      type: "loop",
      description: "Heavy 808s with melodic synths",
      bpm: 140,
      key: "C Minor",
      genre: "Trap",
      price: "499.00",
      audioUrl: "https://www.soundhelix.com/examples/mp3/SoundHelix-Song-1.mp3",
      coverUrl: "",
      uploadedBy: regularUser.id,
      status: "approved",
    },
    {
      title: "Chill Lo-Fi Loop",
      type: "loop",
      description: "Relaxing piano and vinyl crackle",
      bpm: 85,
      key: "A Minor",
      genre: "Lo-Fi",
      price: "299.00",
      audioUrl: "https://www.soundhelix.com/examples/mp3/SoundHelix-Song-2.mp3",
      coverUrl: "",
      uploadedBy: regularUser.id,
      status: "approved",
    },
    {
      title: "Melodic House Groove",
      type: "loop",
      description: "Uplifting melodic house progression",
      bpm: 124,
      key: "G Major",
      genre: "House",
      price: "599.00",
      audioUrl: "https://www.soundhelix.com/examples/mp3/SoundHelix-Song-3.mp3",
      coverUrl: "",
      uploadedBy: regularUser.id,
      status: "approved",
    },
  ];

  for (const loop of sampleLoops) {
    await db.insert(samples).values(loop);
  }

  console.log("✅ Sample loops created");

  // Create some one-shots
  const sampleOneShots = [
    {
      title: "808 Kick",
      type: "oneshot",
      description: "Punchy 808 kick drum",
      bpm: null,
      key: "C",
      genre: "Hip Hop",
      price: "99.00",
      audioUrl: "https://www.soundhelix.com/examples/mp3/SoundHelix-Song-4.mp3",
      coverUrl: "",
      uploadedBy: regularUser.id,
      status: "approved",
    },
    {
      title: "Snare Roll",
      type: "oneshot",
      description: "Crisp snare roll",
      bpm: null,
      key: null,
      genre: "EDM",
      price: "79.00",
      audioUrl: "https://www.soundhelix.com/examples/mp3/SoundHelix-Song-5.mp3",
      coverUrl: "",
      uploadedBy: regularUser.id,
      status: "approved",
    },
  ];

  for (const oneshot of sampleOneShots) {
    await db.insert(samples).values(oneshot);
  }

  console.log("✅ Sample one-shots created");

  console.log("🎉 Seeding complete!");
  process.exit(0);
}

seed().catch((error) => {
  console.error("❌ Seed error:", error);
  process.exit(1);
});
