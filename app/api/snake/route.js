import { connectDB } from "@/lib/mongodb";
import SnakePlayer from "@/models/SnakePlayer";

const MAX_PLAYS = 3;
const LOCK_MS = 1 * 60 * 1000; // 1 minute

function normalizePlayer(player) {
  const now = Date.now();

  const lockedUntilTime = player.lockedUntil
    ? new Date(player.lockedUntil).getTime()
    : 0;

  // RESET EXPIRED LOCK
  if (lockedUntilTime && lockedUntilTime <= now) {
    player.playsUsed = 0;
    player.lockedUntil = null;
  }

  const activeLockUntil = player.lockedUntil
    ? new Date(player.lockedUntil).getTime()
    : null;

  return {
    edCoins: player.edCoins,
    playsUsed: player.playsUsed,
    playsLeft: Math.max(0, MAX_PLAYS - player.playsUsed),
    lockedUntil: activeLockUntil,
    lockMs: LOCK_MS,
    maxPlays: MAX_PLAYS,
  };
}

export async function GET(request) {
  await connectDB();

  const playerKey = request.nextUrl.searchParams.get("playerKey");

  if (!playerKey) {
    return Response.json(
      {
        success: false,
        message: "Missing playerKey",
      },
      { status: 400 }
    );
  }

  const player = await SnakePlayer.findOneAndUpdate(
    { playerKey },
    { $setOnInsert: { playerKey } },
    { new: true, upsert: true }
  );

  // RESET OLD LOCKS
  normalizePlayer(player);

  await player.save();

  return Response.json({
    success: true,
    ...normalizePlayer(player),
  });
}

export async function POST(request) {
  await connectDB();

  const body = await request.json();

  const playerKey = body?.playerKey;
  const action = body?.action || "finish";

  const earnedCoins = Number(body?.earnedCoins ?? 0);

  if (!playerKey) {
    return Response.json(
      {
        success: false,
        message: "Missing playerKey",
      },
      { status: 400 }
    );
  }

  if (!["start", "finish"].includes(action)) {
    return Response.json(
      {
        success: false,
        message: "Invalid action",
      },
      { status: 400 }
    );
  }

  if (
    action === "finish" &&
    (!Number.isFinite(earnedCoins) || earnedCoins < 0)
  ) {
    return Response.json(
      {
        success: false,
        message: "Invalid earnedCoins",
      },
      { status: 400 }
    );
  }

  const player = await SnakePlayer.findOneAndUpdate(
    { playerKey },
    { $setOnInsert: { playerKey } },
    { new: true, upsert: true }
  );

  // NORMALIZE PLAYER
  normalizePlayer(player);

  const lockedUntilTime = player.lockedUntil
    ? new Date(player.lockedUntil).getTime()
    : 0;

  // AUTO RESET EXPIRED LOCKS
  if (lockedUntilTime && lockedUntilTime <= Date.now()) {
    player.playsUsed = 0;
    player.lockedUntil = null;

    await player.save();
  }

  // ACTIVE LOCK CHECK
  if (
    action === "start" &&
    player.lockedUntil &&
    new Date(player.lockedUntil).getTime() > Date.now()
  ) {
    return Response.json(
      {
        success: false,
        message: "Snake game is locked",
        ...normalizePlayer(player),
      },
      { status: 423 }
    );
  }

  // START GAME
  if (action === "start") {
    if (player.playsUsed >= MAX_PLAYS) {
      player.lockedUntil = new Date(Date.now() + LOCK_MS);

      await player.save();

      return Response.json(
        {
          success: false,
          message: "Snake game is locked",
          ...normalizePlayer(player),
        },
        { status: 423 }
      );
    }

    player.playsUsed += 1;
  }

  // FINISH GAME
  if (action === "finish") {
    player.edCoins += Math.floor(earnedCoins);
  }

  // APPLY LOCK AFTER MAX PLAYS
  if (player.playsUsed >= MAX_PLAYS) {
    player.lockedUntil = new Date(Date.now() + LOCK_MS);
  }

  await player.save();

  return Response.json({
    success: true,
    ...normalizePlayer(player),
  });
}