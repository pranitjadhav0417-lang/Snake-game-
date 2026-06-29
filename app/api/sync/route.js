export async function POST(req) {
  try {
    const body = await req.json();

    console.log(body);

    return Response.json({
      success: true,
      coins: body.coins,
    });

  } catch (error) {

    return Response.json({
      success: false,
      error: error.message,
    });
  }
}