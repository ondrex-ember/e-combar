import { NextResponse } from 'next/server'
import { createClient } from '@supabase/supabase-js'
// TOTO JE TEN MAGICKÝ ŘÁDEK: Zakazuje cachování a nutí Next.js načíst data vždy čerstvá!
export const dynamic = 'force-dynamic'

export async function GET() {
  // Inicializace Supabase s MASTER klíčem (ignoruje RLS)
  const supabaseAdmin = createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!
  )

  try {
    // Stáhneme vše potřebné najednou jako Admin
    const { data: profiles } = await supabaseAdmin.from('profiles').select('*').order('created_at', { ascending: false })
    const { data: dashboards } = await supabaseAdmin.from('shared_dashboards').select('*')
    const { data: eshops } = await supabaseAdmin.from('eshops').select('id, name')

    return NextResponse.json({ profiles, dashboards, eshops })
  } catch (error: any) {
    return NextResponse.json({ error: error.message }, { status: 500 })
  }
}
