"use client";

import { useCallback, useEffect, useRef, useState } from "react";

type Point = {
  x: number;
  y: number;
};

const slideCount = 3;
const tileSize = 22;
const boardSize = 20;
const maxSnakePlays = 3;
const snakeLockMs = 1 * 60 * 1000;
const snakeAccountStorageKey = "edquestSnakeAccount";
const initialSnake: Point[] = [
  { x: 8, y: 10 },
  { x: 7, y: 10 },
  { x: 6, y: 10 },
];

const directions: Record<string, Point> = {
  ArrowUp: { x: 0, y: -1 },
  ArrowDown: { x: 0, y: 1 },
  ArrowLeft: { x: -1, y: 0 },
  ArrowRight: { x: 1, y: 0 },
};

type SnakeAccount = {
  edCoins: number;
  playsLeft: number;
  playsUsed: number;
  lockedUntil: number | null;
  maxPlays: number;
};

function randomCoin(snake: Point[]) {
  let coin: Point;

  do {
    coin = {
      x: Math.floor(Math.random() * boardSize),
      y: Math.floor(Math.random() * boardSize),
    };
  } while (snake.some((part) => part.x === coin.x && part.y === coin.y));

  return coin;
}

function defaultSnakeAccount(): SnakeAccount {
  return {
    edCoins: 0,
    playsLeft: maxSnakePlays,
    playsUsed: 0,
    lockedUntil: null,
    maxPlays: maxSnakePlays,
  };
}

function normalizeSnakeAccount(account: SnakeAccount): SnakeAccount {
  if (account.lockedUntil && account.lockedUntil <= Date.now()) {
    return defaultSnakeAccount();
  }

  return {
    ...account,
    playsLeft: Math.max(0, account.maxPlays - account.playsUsed),
  };
}

export default function Home() {
  const [activeSlide, setActiveSlide] = useState(0);
  const [snake, setSnake] = useState<Point[]>(initialSnake);
  const [coin, setCoin] = useState<Point>(() => randomCoin(initialSnake));
  const [direction, setDirection] = useState<Point>({ x: 1, y: 0 });
  const [nextDirection, setNextDirection] = useState<Point>({ x: 1, y: 0 });
  const [coins, setCoins] = useState(0);
  const [account, setAccount] = useState<SnakeAccount>({
    edCoins: 0,
    playsLeft: 3,
    playsUsed: 0,
    lockedUntil: null,
    maxPlays: 3,
  });
  const [lockNow, setLockNow] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);
  const [message, setMessage] = useState("Use arrow keys. Eat coins, avoid walls.");
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const timerRef = useRef<number | null>(null);
  const animationRef = useRef<number | null>(null);
  const runCoinsRef = useRef(0);
  const playerKeyRef = useRef("");

  const isLocked = Boolean(account.lockedUntil && account.lockedUntil > lockNow);
  const lockedMs = isLocked && account.lockedUntil ? account.lockedUntil - lockNow : 0;
  const lockedHours = Math.floor(lockedMs / 3600000);
  const lockedMinutes = Math.ceil((lockedMs % 3600000) / 60000);
  const lockLabel = lockedHours > 0 ? `${lockedHours}h ${lockedMinutes}m` : `${lockedMinutes}m`;
  const chanceCount = isLocked ? 0 : account.playsLeft;
  const chanceLabel = chanceCount === 1 ? "1 chance left" : `${chanceCount} chances left`;
  const speedMs = Math.max(70, 130 - Math.floor(coins / 2) * 7);

  const goToSlide = (index: number) => {
    setActiveSlide((index + slideCount) % slideCount);
  };

  const saveLocalAccount = useCallback((nextAccount: SnakeAccount) => {
    const normalized = normalizeSnakeAccount(nextAccount);
    window.localStorage.setItem(snakeAccountStorageKey, JSON.stringify(normalized));
    setLockNow(Date.now());
    setAccount(normalized);
    return normalized;
  }, []);

  const readLocalAccount = useCallback(() => {
    const storedAccount = window.localStorage.getItem(snakeAccountStorageKey);
    const parsedAccount = storedAccount ? JSON.parse(storedAccount) as SnakeAccount : account;
    return normalizeSnakeAccount(parsedAccount);
  }, [account]);

  const updateLocalAccount = useCallback((updater: (current: SnakeAccount) => SnakeAccount) => {
    const current = readLocalAccount();
    return saveLocalAccount(updater(current));
  }, [readLocalAccount, saveLocalAccount]);

  const syncAccount = useCallback(async () => {
    const storedAccount = window.localStorage.getItem(snakeAccountStorageKey);
    const parsedAccount = storedAccount ? JSON.parse(storedAccount) as SnakeAccount : defaultSnakeAccount();
    saveLocalAccount(normalizeSnakeAccount(parsedAccount));
  }, [saveLocalAccount]);

  const finishRun = useCallback(async (earnedCoins: number) => {
    updateLocalAccount((current) => ({
      ...current,
      edCoins: current.edCoins + Math.floor(earnedCoins),
    }));
  }, [updateLocalAccount]);

  const reserveSnakePlay = useCallback(async () => {
    const current = readLocalAccount();

    if (current.lockedUntil && current.lockedUntil > Date.now()) {
      saveLocalAccount(current);
      setMessage("Snake is locked for 1 minutes after 3 plays.");
      return false;
    }

    if (current.playsUsed >= maxSnakePlays) {
      saveLocalAccount({
        ...current,
        playsLeft: 0,
        lockedUntil: Date.now() + snakeLockMs,
      });
      setMessage("Snake is locked for 1 minutes after 3 plays.");
      return false;
    }

    updateLocalAccount((accountToUpdate) => {
      const playsUsed = accountToUpdate.playsUsed + 1;
      return {
        ...accountToUpdate,
        playsUsed,
        playsLeft: Math.max(0, maxSnakePlays - playsUsed),
        lockedUntil: playsUsed >= maxSnakePlays ? Date.now() + snakeLockMs : null,
      };
    });

    return true;
  }, [readLocalAccount, saveLocalAccount, updateLocalAccount]);

  const drawBoard = useCallback(() => {
    const canvas = canvasRef.current;
    const context = canvas?.getContext("2d");
    if (!canvas || !context) return;

    context.fillStyle = "#07152e";
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.strokeStyle = "rgba(255,255,255,.045)";
    context.lineWidth = 1;

    for (let position = 0; position <= canvas.width; position += tileSize) {
      context.beginPath();
      context.moveTo(position, 0);
      context.lineTo(position, canvas.height);
      context.stroke();
      context.beginPath();
      context.moveTo(0, position);
      context.lineTo(canvas.width, position);
      context.stroke();
    }

    const now = performance.now();
    const coinX = coin.x * tileSize + tileSize / 2;
    const coinY = coin.y * tileSize + tileSize / 2;
    const coinTilt = Math.abs(Math.cos(now / 260));
    const coinWidth = 8 + coinTilt * 11;
    const glow = context.createRadialGradient(coinX, coinY, 2, coinX, coinY, 20);
    glow.addColorStop(0, "#fff9b8");
    glow.addColorStop(0.5, "#ffd25f");
    glow.addColorStop(1, "rgba(255,210,95,0)");

    context.fillStyle = glow;
    context.beginPath();
    context.arc(coinX, coinY, 18, 0, Math.PI * 2);
    context.fill();
    context.save();
    context.translate(coinX, coinY);
    context.fillStyle = "#ffd25f";
    context.beginPath();
    context.ellipse(0, 0, coinWidth, 10, 0, 0, Math.PI * 2);
    context.fill();
    context.strokeStyle = "#9f7114";
    context.lineWidth = 2;
    context.stroke();
    context.fillStyle = "#7c5510";
    context.font = "bold 11px Arial";
    context.textAlign = "center";
    context.textBaseline = "middle";
    if (coinWidth > 12) context.fillText("C", 0, 1);
    context.restore();

    snake.forEach((part, index) => {
      const previous = snake[index - 1];
      const next = snake[index + 1];
      const centerX = part.x * tileSize + tileSize / 2;
      const centerY = part.y * tileSize + tileSize / 2;
      const bodyGradient = context.createRadialGradient(centerX - 4, centerY - 5, 2, centerX, centerY, 15);
      bodyGradient.addColorStop(0, index === 0 ? "#b7fff1" : "#9cf28c");
      bodyGradient.addColorStop(1, index === 0 ? "#1aa36f" : "#198b45");
      context.fillStyle = bodyGradient;
      context.beginPath();
      context.roundRect(part.x * tileSize + 1.5, part.y * tileSize + 1.5, tileSize - 3, tileSize - 3, index === 0 ? 10 : 8);
      context.fill();

      context.strokeStyle = "rgba(7, 50, 31, .42)";
      context.lineWidth = 1;
      context.stroke();

      if (index > 0) {
        context.fillStyle = "rgba(232,255,182,.5)";
        context.beginPath();
        context.arc(centerX - 3, centerY - 4, 2.2, 0, Math.PI * 2);
        context.fill();
      }

      if (index === snake.length - 1 && previous) {
        const tailDx = part.x - previous.x;
        const tailDy = part.y - previous.y;
        context.fillStyle = "#16783d";
        context.beginPath();
        context.moveTo(centerX + tailDx * 9, centerY + tailDy * 9);
        context.lineTo(centerX - tailDy * 7, centerY + tailDx * 7);
        context.lineTo(centerX + tailDy * 7, centerY - tailDx * 7);
        context.closePath();
        context.fill();
      }

      if (index === 0) {
        const faceDirection = next ? { x: part.x - next.x, y: part.y - next.y } : direction;
        const horizontal = faceDirection.x !== 0;
        const eyeA = horizontal ? { x: centerX + faceDirection.x * 5, y: centerY - 5 } : { x: centerX - 5, y: centerY + faceDirection.y * 5 };
        const eyeB = horizontal ? { x: centerX + faceDirection.x * 5, y: centerY + 5 } : { x: centerX + 5, y: centerY + faceDirection.y * 5 };
        const tongueStart = { x: centerX + faceDirection.x * 10, y: centerY + faceDirection.y * 10 };
        const tongueEnd = { x: centerX + faceDirection.x * 18, y: centerY + faceDirection.y * 18 };

        context.strokeStyle = "#ff4f74";
        context.lineWidth = 2;
        context.beginPath();
        context.moveTo(tongueStart.x, tongueStart.y);
        context.lineTo(tongueEnd.x, tongueEnd.y);
        context.stroke();
        context.beginPath();
        context.moveTo(tongueEnd.x, tongueEnd.y);
        context.lineTo(tongueEnd.x - faceDirection.y * 3 - faceDirection.x * 2, tongueEnd.y + faceDirection.x * 3 - faceDirection.y * 2);
        context.moveTo(tongueEnd.x, tongueEnd.y);
        context.lineTo(tongueEnd.x + faceDirection.y * 3 - faceDirection.x * 2, tongueEnd.y - faceDirection.x * 3 - faceDirection.y * 2);
        context.stroke();

        [eyeA, eyeB].forEach((eye) => {
          context.fillStyle = "#fff";
          context.beginPath();
          context.arc(eye.x, eye.y, 3.6, 0, Math.PI * 2);
          context.fill();
          context.fillStyle = "#101010";
          context.beginPath();
          context.arc(eye.x + faceDirection.x * 1.2, eye.y + faceDirection.y * 1.2, 1.6, 0, Math.PI * 2);
          context.fill();
        });
      }
    });
  }, [coin, direction, snake]);

  const resetSnake = useCallback(() => {
    const freshSnake = [...initialSnake];
    setSnake(freshSnake);
    setCoin(randomCoin(freshSnake));
    setDirection({ x: 1, y: 0 });
    setNextDirection({ x: 1, y: 0 });
    setCoins(0);
    runCoinsRef.current = 0;
    setMessage("Use arrow keys. Eat coins, avoid walls.");
  }, []);

  const changeDirection = useCallback(
    (key: string) => {
      const requested = directions[key];
      if (!requested) return;

      const isReverse = requested.x + direction.x === 0 && requested.y + direction.y === 0;
      if (!isReverse) {
        setNextDirection(requested);
      }
    },
    [direction],
  );

  const startSnake = async () => {
    if (isLocked || account.playsLeft <= 0) return;
    const canPlay = await reserveSnakePlay();
    if (!canPlay) return;
    resetSnake();
    setIsPlaying(true);
  };

  useEffect(() => {
    const existingKey = window.localStorage.getItem("edquestSnakePlayerKey");
    const nextKey = existingKey || crypto.randomUUID();
    window.localStorage.setItem("edquestSnakePlayerKey", nextKey);
    playerKeyRef.current = nextKey;
    void Promise.resolve().then(() => syncAccount());
  }, [syncAccount]);

  useEffect(() => {
    const interval = window.setInterval(() => setLockNow(Date.now()), 30000);
    return () => window.clearInterval(interval);
  }, []);

  useEffect(() => {
    if (!playerKeyRef.current || !account.lockedUntil || account.lockedUntil > lockNow) return;
    void Promise.resolve().then(() => syncAccount());
  }, [account.lockedUntil, lockNow, syncAccount]);

  useEffect(() => {
    drawBoard();
  }, [drawBoard]);

  useEffect(() => {
    const animateCoin = () => {
      drawBoard();
      animationRef.current = window.requestAnimationFrame(animateCoin);
    };

    animationRef.current = window.requestAnimationFrame(animateCoin);
    return () => {
      if (animationRef.current) window.cancelAnimationFrame(animationRef.current);
    };
  }, [drawBoard]);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (!directions[event.key]) return;
      event.preventDefault();
      changeDirection(event.key);
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [changeDirection]);

  useEffect(() => {
    if (!isPlaying) return;

    timerRef.current = window.setInterval(() => {
      setSnake((currentSnake) => {
        const currentDirection = nextDirection;
        setDirection(currentDirection);

        const head = {
          x: currentSnake[0].x + currentDirection.x,
          y: currentSnake[0].y + currentDirection.y,
        };
        const hitWall = head.x < 0 || head.y < 0 || head.x >= boardSize || head.y >= boardSize;
        const hitBody = currentSnake.some((part) => part.x === head.x && part.y === head.y);

        if (hitWall || hitBody) {
          setIsPlaying(false);
          setMessage(`Game over! You earned ${runCoinsRef.current} edCoins. Added to your available coins.`);
          finishRun(runCoinsRef.current);
          return currentSnake;
        }

        const nextSnake = [head, ...currentSnake];
        if (head.x === coin.x && head.y === coin.y) {
          setCoins((value) => {
            const nextValue = value + 2;
            runCoinsRef.current = nextValue;
            return nextValue;
          });
          setCoin(randomCoin(nextSnake));
        } else {
          nextSnake.pop();
        }

        return nextSnake;
      });
    }, speedMs);

    return () => {
      if (timerRef.current) window.clearInterval(timerRef.current);
    };
  }, [coin, finishRun, isPlaying, nextDirection, speedMs]);

  return (
    <main className="page-shell">
      <section className="games-panel" aria-label="edQuest games carousel">
        <h1>Play Games earn edCoins</h1>

        <button className="nav-arrow nav-arrow-left" type="button" aria-label="Previous slide" onClick={() => goToSlide(activeSlide - 1)}>
          &lsaquo;
        </button>
        <button className="nav-arrow nav-arrow-right" type="button" aria-label="Next slide" onClick={() => goToSlide(activeSlide + 1)}>
          &rsaquo;
        </button>

        <div className="slides">
          <section className={`slide ${activeSlide === 0 ? "active" : ""}`}>
            <div className="cards-grid">
              <article className="game-card">
                <h2>
                  World of <strong>Words</strong>
                </h2>
                <div className="words-logo" aria-hidden="true">
                  <span>World</span>
                  <small>of</small>
                  <span>Words</span>
                </div>
                <button className="black-button" type="button">Play</button>
                <p>
                  Guess the <strong>word</strong>
                  <br />
                  by entering one letter at a time.
                </p>
              </article>

              <article className="game-card">
                <h2>
                  Wheel of <strong>Wisdom</strong>
                </h2>
                <div className="wheel-wrap" aria-hidden="true">
                  <div className="pointer" />
                  <div className="wheel">
                    <span className="wheel-label label-a">Info Bytes</span>
                    <span className="wheel-label label-b">Avatar</span>
                    <span className="wheel-label label-c">Edcoins</span>
                    <span className="wheel-label label-d">Edcoins</span>
                    <span className="wheel-label label-e">Edcoins</span>
                    <div className="go-circle">GO</div>
                  </div>
                </div>
                <button className="black-button" type="button">Spin</button>
                <p>
                  Take the challenge &amp; earn <strong>100</strong> Edcoins.
                  <br />
                  <small>Every quiz will add value to your performance assessment.</small>
                </p>
              </article>

              <article className="game-card">
                <h2>
                  <strong>Daily</strong> challenge
                </h2>
                <div className="wits-logo" aria-hidden="true">
                  <span>Wits</span>
                  <small>over</small>
                  <span>Week</span>
                </div>
                <button className="black-button" type="button">Begin</button>
                <p>
                  Weekly challenge zone.
                  <br />
                  Complete <strong>tasks &amp; win.</strong>
                </p>
              </article>
            </div>
          </section>

          <section className={`slide ${activeSlide === 1 ? "active" : ""}`}>
            <div className="quest-stage">
              <span className="shots-badge">3/3 left</span>
              <div className="quest-modal">
                <h2>edCoin Quest</h2>
                <ul>
                  <li>You&apos;ve got 15 seconds and one shot!</li>
                  <li>Slide left or right with the trackpad.</li>
                  <li>Earn edcoins, and boost your score.</li>
                </ul>
                <button className="blue-button" type="button">Play X 3</button>
              </div>
            </div>
          </section>

          <section className={`slide ${activeSlide === 2 ? "active" : ""}`}>
            <div className="snake-stage">
              <div className="snake-topbar">
                <div className="snake-title-pill">
                  <h2>Snake Coin Run</h2>
                </div>
                <div className="snake-stat-pill">
                  <span>Available</span>
                  <strong>{account.edCoins}</strong>
                  <small>edCoins</small>
                </div>
                <div className="snake-stat-pill">
                  <span>This run</span>
                  <strong>{coins}</strong>
                  <small>edCoins</small>
                </div>
                <div className="snake-stat-pill">
                  <span>Chances</span>
                  <strong>{isLocked ? "Locked" : chanceLabel}</strong>
                  <small>{isLocked ? `Wait ${lockLabel}` : `Speed ${Math.round(130 / speedMs * 100)}%`}</small>
                </div>
              </div>

              <div className="snake-board-wrap">
                <canvas ref={canvasRef} width={440} height={440} aria-label="Snake game board" />
                {!isPlaying && (
                  <div className="snake-overlay">
                    <h3>{isLocked ? "Locked" : coins > 0 ? "Nice run" : "Ready?"}</h3>
                    <p>{isLocked ? `You can play again in ${lockLabel}.` : message}</p>
                    <button className="black-button" type="button" onClick={startSnake} disabled={isLocked || account.playsLeft <= 0}>
                      {isLocked ? "Wait" : coins > 0 ? "Play Again" : "Play"}
                    </button>
                  </div>
                )}
              </div>
            </div>
          </section>
        </div>

        <div className="dots" aria-label="Game slide pagination">
          {Array.from({ length: slideCount }).map((_, index) => (
            <button
              className={`dot ${activeSlide === index ? "active" : ""}`}
              type="button"
              aria-label={`Slide ${index + 1}`}
              key={index}
              onClick={() => goToSlide(index)}
            />
          ))}
        </div>
      </section>

      <aside className="eddy-widget" aria-label="Ask Eddy">
        <div className="bot-face">*</div>
        <span>Ask Eddy</span>
      </aside>
    </main>
  );
}


