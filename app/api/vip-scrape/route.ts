import { NextResponse } from 'next/server'
import { supabase } from '@/lib/supabase'

export async function POST(req: Request) {
  try {
    const { url, userId } = await req.json()

    if (!url || !userId) {
      return NextResponse.json({ error: 'Chybí URL nebo ID uživatele' }, { status: 400 })
    }

    // 1. Vydolování názvu e-shopu z URL (např. získá "alza.cz" z "trustpilot.com/review/alza.cz")
    const domainMatch = url.match(/review\/([^/]+)/)
    const domainName = domainMatch ? domainMatch[1] : 'Neznámý VIP E-shop'

    // 2. Bleskový Golem - stažení HTML přímo z Vercel serveru
    const response = await fetch(url, {
      headers: { "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36" }
    })
    const html = await response.text()

    // 3. Chirurgická těžba recenzí z __NEXT_DATA__
    const nextDataMatch = html.match(/<script id="__NEXT_DATA__" type="application\/json">([\s\S]*?)<\/script>/)
    if (!nextDataMatch) {
      return NextResponse.json({ error: 'Nenalezeny žádné recenze. Zkontrolujte URL.' }, { status: 400 })
    }

    const fullData = JSON.parse(nextDataMatch[1])
    const rawReviews = fullData.props.pageProps.reviews || []
    
    if (rawReviews.length === 0) {
      return NextResponse.json({ error: 'E-shop nemá na Trustpilotu žádné recenze.' }, { status: 400 })
    }

    // 4. Výpočet našeho AI skóre
    const totalStars = rawReviews.reduce((sum: number, r: any) => sum + r.rating, 0)
    const aiScore = ((totalStars / rawReviews.length) * 2).toFixed(1)

    // 5. Uložení privátního e-shopu do Supabase (is_public = FALSE -> VIP soukromí!)
    const { data: newEshop, error: eshopError } = await supabase
      .from('eshops')
      .insert({
        name: domainName,
        slug: domainName.toLowerCase().replace(/[^a-z0-9]+/g, '-'),
        is_public: false
      })
      .select('id')
      .single()

    if (eshopError) throw eshopError

    // 6. Uložení evaluace do databáze
    await supabase.from('evaluations').insert({
      eshop_id: newEshop.id,
      score: parseFloat(aiScore),
      top_pros: ['Rychlá VIP analýza'],
      top_cons: ['Rychlá VIP analýza'],
      source_name: 'Trustpilot',
      source_url: url,
      reviews_count: rawReviews.length
    })

    // Vracíme ID nového e-shopu, aby si ho dashboard mohl rovnou přidat
    return NextResponse.json({ success: true, newEshopId: newEshop.id })

  } catch (err: any) {
    return NextResponse.json({ error: err.message }, { status: 500 })
  }
}
