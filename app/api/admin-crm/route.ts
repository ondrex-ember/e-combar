import { NextResponse } from 'next/server'
import { createClient } from '@supabase/supabase-js'

export const dynamic = 'force-dynamic'

export async function GET() {
  const supabaseAdmin = createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!
  )

  try {
    // ZDE BYLA CHYBA: Odstraněno řazení podle neexistujícího sloupce created_at
    const { data: profiles, error: profErr } = await supabaseAdmin.from('profiles').select('*')
    const { data: dashboards } = await supabaseAdmin.from('shared_dashboards').select('*')
    const { data: eshops } = await supabaseAdmin.from('eshops').select('id, name')

    if (profErr) throw profErr;

    return NextResponse.json({ profiles, dashboards, eshops })
  } catch (error: any) {
    return NextResponse.json({ error: error.message }, { status: 500 })
  }
}
