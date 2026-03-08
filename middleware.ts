import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';

export function middleware(req: NextRequest) {
  // Chráníme pouze cestu k vašemu admin panelu
  if (req.nextUrl.pathname.startsWith('/admin-tajne')) {
    const authHeader = req.headers.get('authorization');

    if (authHeader) {
      const auth = authHeader.split(' ')[1];
      // Dekódování Basic Auth (admin:heslo)
      const decoded = atob(auth).split(':');
      const user = decoded[0];
      const pwd = decoded[1];

      // Kontrola proti proměnné ve Vercelu
      if (user === 'admin' && pwd === process.env.ADMIN_PASSWORD) {
        return NextResponse.next();
      }
    }

    // Pokud login nesedí, vyhodíme okno pro přihlášení
    return new NextResponse('Přístup odepřen!', {
      status: 401,
      headers: {
        'WWW-Authenticate': 'Basic realm="Vstup do velina E-comBar"',
      },
    });
  }

  return NextResponse.next();
}