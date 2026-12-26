import { count, eq } from "drizzle-orm";
import {
  db,
  profiles,
  wallets,
  whatsappAccounts,
  whatsappMessages,
  referrals,
  adminSettings,
  activityLogs,
} from "@/db";
import { hashPassword } from "./auth";
import {
  recordVerifiedEarning,
  submitWithdrawalRequest,
  adminProcessWithdrawal,
} from "./ledger";

let seedPromise: Promise<void> | null = null;

export async function ensureSeeded(): Promise<void> {
  if (seedPromise) {
    return seedPromise;
  }
  seedPromise = runSeed().catch((err) => {
    seedPromise = null;
    console.error("Seed error:", err);
  });
  return seedPromise;
}

async function runSeed() {
  const [{ value: existingUsers }] = await db
    .select({ value: count() })
    .from(profiles);

  if (Number(existingUsers) > 0) {
    return;
  }

  // 1. Seed Admin Settings
  const defaultSettings = [
    {
      settingKey: "min_withdraw_amount",
      settingValue: "100000",
      description: "Nominal minimum penarikan saldo (IDR)",
    },
    {
      settingKey: "commission_level_1_percent",
      settingValue: "10",
      description: "Persentase komisi referral langsung (Level 1)",
    },
    {
      settingKey: "commission_level_2_percent",
      settingValue: "3",
      description: "Persentase komisi referral bertingkat (Level 2)",
    },
    {
      settingKey: "multi_tier_referral_enabled",
      settingValue: "true",
      description: "Aktifkan komisi referral bertingkat (2 Level)",
    },
    {
      settingKey: "earning_per_message_idr",
      settingValue: "1500",
      description: "Insentif per pesan bisnis opt-in terkirim (IDR)",
    },
    {
      settingKey: "max_daily_blast_per_account",
      settingValue: "250",
      description: "Batas pengiriman pesan template opt-in per akun per hari",
    },
    {
      settingKey: "whatsapp_api_mode",
      settingValue: "demo",
      description: "Mode koneksi WhatsApp Business Platform (demo / official_cloud_api)",
    },
    {
      settingKey: "platform_announcement",
      settingValue:
        "Gunakan integrasi resmi WhatsApp Business Platform & daftar penerima yang telah memberikan persetujuan (opt-in).",
      description: "Pengumuman kepatuhan sistem",
    },
  ];

  await db.insert(adminSettings).values(defaultSettings).onConflictDoNothing();

  // Never create publicly documented demo users, passwords, balances, or sample transactions in production.
  // Production administrator access must be provisioned separately by the project owner.
  if (process.env.NODE_ENV === "production") {
    return;
  }

  // 2. Seed Profiles
  const adminPassword = hashPassword("Admin123!");
  const memberPassword = hashPassword("Member123!");

  const [adminUser] = await db
    .insert(profiles)
    .values({
      username: "admin_terimawa",
      email: "admin@terimawa.id",
      passwordHash: adminPassword,
      fullName: "Administrator TerimaWa",
      phone: "+628110009988",
      bankName: "Bank Mandiri",
      bankAccountNumber: "1370098827162",
      bankAccountHolder: "PT TerimaWa Digital",
      referralCode: "ADMINWA",
      role: "admin",
      isOnline: true,
      status: "active",
      avatarColor: "#047857",
    })
    .returning();

  const [budi] = await db
    .insert(profiles)
    .values({
      username: "budi_santoso",
      email: "budi@terimawa.id",
      passwordHash: memberPassword,
      fullName: "Budi Santoso",
      phone: "+6281288902627",
      bankName: "BCA",
      bankAccountNumber: "7410884921",
      bankAccountHolder: "Budi Santoso",
      referralCode: "BUDI2026",
      role: "user",
      isOnline: true,
      status: "active",
      avatarColor: "#059669",
    })
    .returning();

  const [siti] = await db
    .insert(profiles)
    .values({
      username: "siti_rahma",
      email: "siti@terimawa.id",
      passwordHash: memberPassword,
      fullName: "Siti Rahmawati",
      phone: "+6281377619022",
      bankName: "BRI",
      bankAccountNumber: "034101009283501",
      bankAccountHolder: "",
      referralCode: "SITI2026",
      referredById: budi.id,
      role: "user",
      isOnline: true,
      status: "active",
      avatarColor: "#0D9488",
    })
    .returning();

  const [andi] = await db
    .insert(profiles)
    .values({
      username: "andi_pratama",
      email: "andi@terimawa.id",
      passwordHash: memberPassword,
      fullName: "Andi Pratama Putra",
      phone: "+6285211983400",
      bankName: "BNI",
      bankAccountNumber: "0882910445",
      bankAccountHolder: "Andi Pratama Putra",
      referralCode: "ANDI2026",
      referredById: budi.id,
      role: "user",
      isOnline: false,
      status: "active",
      avatarColor: "#2563EB",
    })
    .returning();

  const [dewi] = await db
    .insert(profiles)
    .values({
      username: "dewi_lestari",
      email: "dewi@terimawa.id",
      passwordHash: memberPassword,
      fullName: "Dewi Lestari",
      phone: "+6287822310944",
      bankName: "Bank Mandiri",
      bankAccountNumber: "1440021908831",
      bankAccountHolder: "Dewi Lestari",
      referralCode: "DEWI2026",
      referredById: siti.id,
      role: "user",
      isOnline: true,
      status: "active",
      avatarColor: "#7C3AED",
    })
    .returning();

  // Initialize wallets
  for (const u of [adminUser, budi, siti, andi, dewi]) {
    await db.insert(wallets).values({
      userId: u.id,
      availableBalance: 0,
      lockedBalance: 0,
      totalEarned: 0,
      totalWithdrawn: 0,
    });
  }

  // 3. Seed Referrals (Level 1 & Level 2)
  await db.insert(referrals).values([
    {
      referrerId: budi.id,
      referredUserId: siti.id,
      tierLevel: 1,
      status: "active",
      joinedAt: new Date(Date.now() - 10 * 86400000),
    },
    {
      referrerId: budi.id,
      referredUserId: andi.id,
      tierLevel: 1,
      status: "active",
      joinedAt: new Date(Date.now() - 7 * 86400000),
    },
    {
      referrerId: siti.id,
      referredUserId: dewi.id,
      tierLevel: 1,
      status: "active",
      joinedAt: new Date(Date.now() - 4 * 86400000),
    },
    {
      referrerId: budi.id,
      referredUserId: dewi.id,
      tierLevel: 2,
      status: "active",
      joinedAt: new Date(Date.now() - 4 * 86400000),
    },
  ]);

  // 4. Seed WhatsApp Accounts
  const now = Date.now();
  const [waBudi1, waBudi2] = await db
    .insert(whatsappAccounts)
    .values([
      {
        userId: budi.id,
        phoneNumber: "+6281288902627",
        deviceName: "Samsung Galaxy S24 Business",
        status: "active",
        connectionMode: "demo",
        wabaId: "WABA-ID-892011",
        phoneNumberId: "PN-99018271",
        qualityRating: "GREEN",
        dailyLimit: 250,
        messagesSentCount: 68,
        messagesReceivedCount: 45,
        optInVerified: true,
        connectedAt: new Date(now - 14 * 86400000),
        lastSyncAt: new Date(now - 15 * 60000),
      },
      {
        userId: budi.id,
        phoneNumber: "+6281399201145",
        deviceName: "iPhone 15 Pro CS Utama",
        status: "active",
        connectionMode: "demo",
        wabaId: "WABA-ID-892012",
        phoneNumberId: "PN-99018272",
        qualityRating: "GREEN",
        dailyLimit: 250,
        messagesSentCount: 45,
        messagesReceivedCount: 29,
        optInVerified: true,
        connectedAt: new Date(now - 9 * 86400000),
        lastSyncAt: new Date(now - 8 * 60000),
      },
      {
        userId: budi.id,
        phoneNumber: "+6285710293847",
        deviceName: "Xiaomi Redmi Operasional",
        status: "offline",
        connectionMode: "demo",
        wabaId: "WABA-ID-892019",
        phoneNumberId: "PN-99018279",
        qualityRating: "YELLOW",
        dailyLimit: 250,
        messagesSentCount: 14,
        messagesReceivedCount: 8,
        optInVerified: true,
        connectedAt: new Date(now - 20 * 86400000),
        lastSyncAt: new Date(now - 2 * 86400000),
      },
    ])
    .returning();

  const [waSiti] = await db
    .insert(whatsappAccounts)
    .values({
      userId: siti.id,
      phoneNumber: "+6281377619022",
      deviceName: "Oppo Reno 11 Bisnis",
      status: "active",
      connectionMode: "demo",
      wabaId: "WABA-ID-771001",
      phoneNumberId: "PN-771001",
      qualityRating: "GREEN",
      dailyLimit: 250,
      messagesSentCount: 43,
      messagesReceivedCount: 19,
      optInVerified: true,
      connectedAt: new Date(now - 8 * 86400000),
    })
    .returning();

  const [waAndi] = await db
    .insert(whatsappAccounts)
    .values({
      userId: andi.id,
      phoneNumber: "+6285211983400",
      deviceName: "Vivo V30 Toko Online",
      status: "active",
      connectionMode: "demo",
      wabaId: "WABA-ID-661009",
      phoneNumberId: "PN-661009",
      qualityRating: "GREEN",
      dailyLimit: 250,
      messagesSentCount: 92,
      messagesReceivedCount: 38,
      optInVerified: true,
      connectedAt: new Date(now - 6 * 86400000),
    })
    .returning();

  // 5. Seed realistic 12-day WhatsApp opt-in message history for Budi's Activity Chart
  const dailyCounts = [1, 2, 1, 3, 2, 4, 2, 3, 5, 2, 4, 6];
  const sampleRecipients = [
    { phone: "+628129001122", name: "Rina Kusuma" },
    { phone: "+628138812301", name: "Hendra Wijaya" },
    { phone: "+628567710293", name: "Nadia Putri" },
    { phone: "+628778829104", name: "Fajar Nugroho" },
    { phone: "+628190028374", name: "Maya Sari" },
  ];

  const messageRows = [];
  for (let dayIdx = 0; dayIdx < dailyCounts.length; dayIdx++) {
    const daysAgo = dailyCounts.length - 1 - dayIdx;
    const countForDay = dailyCounts[dayIdx];
    for (let m = 0; m < countForDay; m++) {
      const rec = sampleRecipients[(dayIdx + m) % sampleRecipients.length];
      messageRows.push({
        userId: budi.id,
        whatsappAccountId: m % 2 === 0 ? waBudi1.id : waBudi2.id,
        recipientPhone: rec.phone,
        recipientName: rec.name,
        templateName: m % 2 === 0 ? "notifikasi_pesanan_resmi" : "update_member_optin",
        messageContent: `Halo ${rec.name}, pembaruan layanan resmi TerimaWa telah tersedia sesuai persetujuan opt-in Anda.`,
        direction: "outbound",
        optInConfirmed: true,
        isDemo: true,
        status: "delivered",
        rewardAmount: 1500,
        createdAt: new Date(now - daysAgo * 86400000 + m * 3600000),
      });
    }
  }
  await db.insert(whatsappMessages).values(messageRows);

  // Also add message rows for Siti & Andi
  await db.insert(whatsappMessages).values([
    {
      userId: siti.id,
      whatsappAccountId: waSiti.id,
      recipientPhone: "+628129001122",
      recipientName: "Rina Kusuma",
      templateName: "notifikasi_pesanan_resmi",
      messageContent: "Pesanan Anda sedang diproses.",
      direction: "outbound",
      optInConfirmed: true,
      isDemo: true,
      status: "delivered",
      rewardAmount: 1500,
    },
    {
      userId: andi.id,
      whatsappAccountId: waAndi.id,
      recipientPhone: "+628138812301",
      recipientName: "Hendra Wijaya",
      templateName: "konfirmasi_pembayaran_resmi",
      messageContent: "Pembayaran Anda telah terkonfirmasi.",
      direction: "outbound",
      optInConfirmed: true,
      isDemo: true,
      status: "delivered",
      rewardAmount: 1500,
    },
  ]);

  // 6. Seed Real Ledger Earnings & Multi-tier Referral Commissions!
  // Budi direct WhatsApp campaign earnings
  await recordVerifiedEarning({
    userId: budi.id,
    amount: 240000,
    description: "Insentif Pengiriman Template Opt-in Batch #101 (Samsung S24 Business)",
    referenceType: "whatsapp_account",
    referenceId: waBudi1.id,
  });

  await recordVerifiedEarning({
    userId: budi.id,
    amount: 255000,
    description: "Insentif Pengiriman Template Opt-in Batch #104 (iPhone 15 Pro CS Utama)",
    referenceType: "whatsapp_account",
    referenceId: waBudi2.id,
  });

  // Siti earns Rp 64.500 -> automatically pays 10% (Rp 6.450) Level 1 commission to Budi!
  await recordVerifiedEarning({
    userId: siti.id,
    amount: 64500,
    description: "Insentif Pesan Terverifikasi WhatsApp Opt-in (43 pesan)",
    referenceType: "whatsapp_account",
    referenceId: waSiti.id,
  });

  // Andi earns Rp 250.000 -> automatically pays 10% (Rp 25.000) Level 1 commission to Budi!
  await recordVerifiedEarning({
    userId: andi.id,
    amount: 250000,
    description: "Insentif Kampanye Notifikasi Pelanggan Opt-in",
    referenceType: "whatsapp_account",
    referenceId: waAndi.id,
  });

  // Dewi earns Rp 120.000 -> automatically pays 10% (Rp 12.000) Level 1 to Siti AND 3% (Rp 3.600) Level 2 to Budi!
  await recordVerifiedEarning({
    userId: dewi.id,
    amount: 120000,
    description: "Insentif Pengiriman Pesan Bisnis Terverifikasi",
    referenceType: "profile",
    referenceId: dewi.id,
  });

  // 7. Seed Real Withdrawal History via Ledger Engine
  // Budi historical Approved withdrawal Rp 150.000
  const wdBudiApproved = await submitWithdrawalRequest({
    userId: budi.id,
    amount: 150000,
    bankName: "BCA",
    bankAccountNumber: "7410884921",
    bankAccountHolder: "Budi Santoso",
  });
  await adminProcessWithdrawal({
    adminId: adminUser.id,
    withdrawalId: wdBudiApproved.withdrawal.id,
    nextStatus: "approved",
    adminNote: "Transfer BCA berhasil diproses tepat waktu.",
  });

  // Budi historical Rejected withdrawal Rp 100.000 (refunded cleanly back to Budi's ledger!)
  const wdBudiRejected = await submitWithdrawalRequest({
    userId: budi.id,
    amount: 100000,
    bankName: "BCA",
    bankAccountNumber: "7410884900",
    bankAccountHolder: "Budi Santoso",
  });
  await adminProcessWithdrawal({
    adminId: adminUser.id,
    withdrawalId: wdBudiRejected.withdrawal.id,
    nextStatus: "rejected",
    adminNote: "Nomor rekening kurang sesuai, dana dikembalikan ke saldo tersedia.",
  });

  // Andi active Pending withdrawal Rp 120.000 (ready for Admin Panel review!)
  await submitWithdrawalRequest({
    userId: andi.id,
    amount: 120000,
    bankName: "BNI",
    bankAccountNumber: "0882910445",
    bankAccountHolder: "Andi Pratama Putra",
  });

  // Dewis Processing withdrawal Rp 100.000
  const wdDewiProc = await submitWithdrawalRequest({
    userId: dewi.id,
    amount: 100000,
    bankName: "Bank Mandiri",
    bankAccountNumber: "1440021908831",
    bankAccountHolder: "Dewi Lestari",
  });
  await adminProcessWithdrawal({
    adminId: adminUser.id,
    withdrawalId: wdDewiProc.withdrawal.id,
    nextStatus: "processing",
    adminNote: "Sedang dalam antrean kliring bank.",
  });

  // Update admin_settings updatedById
  await db
    .update(adminSettings)
    .set({ updatedById: adminUser.id });

  await db.insert(activityLogs).values({
    actorId: adminUser.id,
    actorRole: "admin",
    action: "SYSTEM_INITIALIZED",
    entityType: "system",
    entityId: "terimawa-v1",
    metadata: JSON.stringify({ note: "Inisialisasi data awal TerimaWa selesai" }),
  });
}
