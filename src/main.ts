import { SecretHouseSafari } from './gameEngine';

async function bootstrap(): Promise<void> {
  const canvas = document.getElementById('game-canvas') as HTMLCanvasElement | null;
  if (!canvas) {
    throw new Error('Missing #game-canvas');
  }

  try {
    await document.fonts.ready;
  } catch {
    // Continue even if font readiness rejects
  }

  const game = new SecretHouseSafari(canvas);
  await game.init();
}

void bootstrap();
