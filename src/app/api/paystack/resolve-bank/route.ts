import { NextResponse } from "next/server";

export const runtime = "nodejs";

function getPaystackSecretKey(): string {
  const key = process.env.PAYSTACK_SECRET_KEY;
  if (!key) {
    throw new Error("PAYSTACK_SECRET_KEY is not configured.");
  }
  return key;
}

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const action = searchParams.get("action");

  try {
    const secretKey = getPaystackSecretKey();

    if (action === "banks") {
      const response = await fetch("https://api.paystack.co/bank?country=nigeria&perPage=100", {
        headers: {
          Authorization: `Bearer ${secretKey}`,
        },
        cache: "no-store",
      });

      const payload = (await response.json()) as {
        status?: boolean;
        message?: string;
        data?: Array<{ name: string; code: string; active?: boolean }>;
      };

      if (!response.ok || !payload.status) {
        return NextResponse.json(
          { error: payload.message ?? "Unable to fetch bank list from Paystack." },
          { status: response.status || 502 },
        );
      }

      const banks = (payload.data ?? [])
        .filter((b) => b.active !== false)
        .map((b) => ({ name: b.name, code: b.code }));

      return NextResponse.json({ banks });
    }

    const accountNumber = searchParams.get("account_number")?.trim() ?? "";
    const bankCode = searchParams.get("bank_code")?.trim() ?? "";

    if (!/^\d{10}$/.test(accountNumber)) {
      return NextResponse.json(
        { error: "Account number must be a valid 10-digit NUBAN." },
        { status: 400 },
      );
    }

    if (!bankCode) {
      return NextResponse.json({ error: "bank_code is required." }, { status: 400 });
    }

    const resolveUrl = `https://api.paystack.co/bank/resolve?account_number=${encodeURIComponent(
      accountNumber,
    )}&bank_code=${encodeURIComponent(bankCode)}`;

    const response = await fetch(resolveUrl, {
      headers: {
        Authorization: `Bearer ${secretKey}`,
      },
      cache: "no-store",
    });

    const payload = (await response.json()) as {
      status?: boolean;
      message?: string;
      data?: { account_number: string; account_name: string; bank_id?: number };
    };

    if (!response.ok || !payload.status || !payload.data?.account_name) {
      return NextResponse.json(
        { error: payload.message ?? "Could not resolve bank account details." },
        { status: response.status === 200 ? 400 : response.status || 400 },
      );
    }

    return NextResponse.json({
      account_number: payload.data.account_number,
      account_name: payload.data.account_name,
      bank_code: bankCode,
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Paystack bank resolution failed.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
