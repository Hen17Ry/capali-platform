import { desc, sql } from 'drizzle-orm'
import { db } from '~~/server/db'
import { donations } from '~~/server/db/schema'
import { defineAdminHandler } from '~~/server/utils/auth'

// Accès réservé aux administrateurs (defineAdminHandler et server/middleware/admin.ts).
export default defineAdminHandler(async () => {
  const [donationsList, [stats]] = await Promise.all([
    db.select().from(donations).orderBy(desc(donations.createdAt)).limit(1000),
    // Seuls les dons confirmés sont comptabilisés dans le total.
    db.select({
      totalAmount: sql<number>`coalesce(sum(case when ${donations.status} = 'completed' then ${donations.amount} else 0 end), 0)::int`,
      totalDonors: sql<number>`count(distinct case when ${donations.status} = 'completed' then ${donations.email} end)::int`,
      totalCompletedDonations: sql<number>`count(*) filter (where ${donations.status} = 'completed')::int`,
    }).from(donations),
  ])

  return {
    data: donationsList,
    stats: stats ?? { totalAmount: 0, totalDonors: 0, totalCompletedDonations: 0 },
  }
})
