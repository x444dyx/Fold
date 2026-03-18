/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useRef, useState, useCallback } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { fetchTopScores, submitScore, type LeaderboardEntry } from './lib/leaderboard';

// --- Constants ---
const TARGET_SIZE = 120; // The "ideal" inner square size
const INITIAL_SIZE = 480; // Starting size of the frame
const INITIAL_MARGIN = 18; // Success window
const PERFECT_MARGIN = 4; // Perfect hit window
const MIN_MARGIN = 6; // Hardest difficulty margin
const BASE_SPEED = 2.4; // Initial contraction speed
const MAX_SPEED = 6.5; // Maximum contraction speed

type GameState = 'START' | 'PLAYING' | 'GAMEOVER';
type ShapeType = 'SQUARE' | 'CIRCLE' | 'TRIANGLE' | 'STAR';

export default function App() {
  const [gameState, setGameState] = useState<GameState>('START');
  const [shape, setShape] = useState<ShapeType>('CIRCLE');
  const [score, setScore] = useState(0);
  const [bestScore, setBestScore] = useState(0);
  const [feedback, setFeedback] = useState<'PERFECT' | 'SUCCESS' | null>(null);

  const [leaderboard, setLeaderboard] = useState<LeaderboardEntry[]>([]);
  const [playerName, setPlayerName] = useState('');
  const [isSubmittingScore, setIsSubmittingScore] = useState(false);
  const [scoreSubmitted, setScoreSubmitted] = useState(false);
  const [leaderboardError, setLeaderboardError] = useState('');

  const canvasRef = useRef<HTMLCanvasElement>(null);
  const requestRef = useRef<number | null>(null);
  const gameStateRef = useRef<GameState>('START');
  const shapeRef = useRef<ShapeType>('CIRCLE');
  const scoreRef = useRef(0);

  // Game variables (non-state for performance)
  const currentSize = useRef(INITIAL_SIZE);
  const speed = useRef(BASE_SPEED);
  const margin = useRef(INITIAL_MARGIN);
  const flashOpacity = useRef(0);

  // Initialize best score
  useEffect(() => {
    const saved = localStorage.getItem('fold_best_score');
    if (saved) setBestScore(parseInt(saved, 10));
    gameStateRef.current = 'START';
  }, []);

  // Update refs when state changes
  useEffect(() => {
    gameStateRef.current = gameState;
    shapeRef.current = shape;
    scoreRef.current = score;
  }, [gameState, shape, score]);

  const loadLeaderboard = useCallback(async () => {
    try {
      const data = await fetchTopScores();
      setLeaderboard(data);
      setLeaderboardError('');
    } catch (err) {
      console.error(err);
      setLeaderboardError('Could not load leaderboard');
    }
  }, []);

  useEffect(() => {
    if (gameState === 'GAMEOVER') {
      loadLeaderboard();
      setScoreSubmitted(false);
      setPlayerName('');
    }
  }, [gameState, loadLeaderboard]);

  const resetGame = useCallback(() => {
    setScore(0);
    currentSize.current = INITIAL_SIZE;
    speed.current = BASE_SPEED;
    margin.current = INITIAL_MARGIN;
    setPlayerName('');
    setScoreSubmitted(false);
    setLeaderboardError('');
    setFeedback(null);
    setGameState('PLAYING');
  }, []);

  const handleInput = useCallback((e?: React.PointerEvent | PointerEvent) => {
    if (e) {
      const target = e.target as HTMLElement;
      if (target.closest('.shape-btn')) return;
      if (target.closest('button')) return;
      if (target.closest('input')) return;

      if ('preventDefault' in e) e.preventDefault();
      if ('stopPropagation' in e) e.stopPropagation();
    }

    if (gameStateRef.current === 'START') {
      resetGame();
      return;
    }

    if (gameStateRef.current !== 'PLAYING') return;

    const diff = Math.abs(currentSize.current - TARGET_SIZE);

    if (diff <= margin.current) {
      const isPerfect = diff <= PERFECT_MARGIN;
      setFeedback(isPerfect ? 'PERFECT' : 'SUCCESS');
      setScore(prev => {
        const newScore = prev + 1;
        if (newScore > bestScore) {
          setBestScore(newScore);
          localStorage.setItem('fold_best_score', newScore.toString());
        }
        return newScore;
      });

      speed.current = Math.min(MAX_SPEED, BASE_SPEED + (scoreRef.current * 0.15));
      margin.current = Math.max(MIN_MARGIN, INITIAL_MARGIN - (scoreRef.current * 0.2));

      currentSize.current = INITIAL_SIZE;
      flashOpacity.current = 1.0;

      setTimeout(() => setFeedback(null), 800);
    } else {
      setGameState('GAMEOVER');
    }
  }, [bestScore, resetGame]);

  const handleSubmitScore = async () => {
    if (isSubmittingScore || scoreSubmitted || score <= 0) return;

    try {
      setIsSubmittingScore(true);
      setLeaderboardError('');
      await submitScore(playerName, score);
      setScoreSubmitted(true);
      await loadLeaderboard();
    } catch (err) {
      console.error(err);
      setLeaderboardError(err instanceof Error ? err.message : 'Failed to submit score');
    } finally {
      setIsSubmittingScore(false);
    }
  };

  const drawShape = (
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    size: number,
    type: ShapeType,
    isTarget: boolean
  ) => {
    ctx.beginPath();
    if (type === 'SQUARE') {
      ctx.rect(x - size / 2, y - size / 2, size, size);
    } else if (type === 'CIRCLE') {
      ctx.arc(x, y, size / 2, 0, Math.PI * 2);
    } else if (type === 'TRIANGLE') {
      const h = size * (Math.sqrt(3) / 2);
      ctx.moveTo(x, y - h / 2);
      ctx.lineTo(x - size / 2, y + h / 2);
      ctx.lineTo(x + size / 2, y + h / 2);
      ctx.closePath();
    } else if (type === 'STAR') {
      const points = 5;
      const outerRadius = size / 2;
      const innerRadius = size / 4.5;
      for (let i = 0; i < points * 2; i++) {
        const radius = i % 2 === 0 ? outerRadius : innerRadius;
        const angle = (i * Math.PI) / points - Math.PI / 2;
        const px = x + radius * Math.cos(angle);
        const py = y + radius * Math.sin(angle);
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.closePath();
    }

    if (isTarget) {
      ctx.setLineDash([5, 5]);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.fillStyle = 'rgba(255, 255, 255, 0.03)';
      ctx.fill();
    } else {
      ctx.stroke();

      if (type === 'SQUARE') {
        const accentLen = 15;
        ctx.beginPath();
        ctx.moveTo(x - size / 2, y - size / 2 + accentLen);
        ctx.lineTo(x - size / 2, y - size / 2);
        ctx.lineTo(x - size / 2 + accentLen, y - size / 2);
        ctx.moveTo(x + size / 2 - accentLen, y - size / 2);
        ctx.lineTo(x + size / 2, y - size / 2);
        ctx.lineTo(x + size / 2, y - size / 2 + accentLen);
        ctx.moveTo(x + size / 2, y + size / 2 - accentLen);
        ctx.lineTo(x + size / 2, y + size / 2);
        ctx.lineTo(x + size / 2 - accentLen, y + size / 2);
        ctx.moveTo(x - size / 2 + accentLen, y + size / 2);
        ctx.lineTo(x - size / 2, y + size / 2);
        ctx.lineTo(x - size / 2, y + size / 2 - accentLen);
        ctx.stroke();
      }
    }
  };

  const draw = useCallback(() => {
    if (!canvasRef.current) return;
    const ctx = canvasRef.current.getContext('2d');
    if (!ctx) return;

    const width = canvasRef.current.width;
    const height = canvasRef.current.height;
    const centerX = width / 2;
    const centerY = height / 2;

    ctx.fillStyle = '#050505';
    ctx.fillRect(0, 0, width, height);

    if (gameStateRef.current === 'PLAYING') {
      currentSize.current -= speed.current;

      if (currentSize.current < TARGET_SIZE - margin.current * 2) {
        setGameState('GAMEOVER');
      }
    }

    ctx.strokeStyle = 'rgba(255, 255, 255, 0.15)';
    ctx.lineWidth = 1.5;
    drawShape(ctx, centerX, centerY, TARGET_SIZE, shapeRef.current, true);

    if (gameStateRef.current === 'PLAYING' || gameStateRef.current === 'GAMEOVER') {
      ctx.strokeStyle = gameStateRef.current === 'GAMEOVER' ? 'rgba(255, 255, 255, 0.2)' : 'rgba(255, 255, 255, 0.9)';
      ctx.lineWidth = 1.5;
      drawShape(ctx, centerX, centerY, currentSize.current, shapeRef.current, false);
    }

    if (flashOpacity.current > 0) {
      ctx.fillStyle = `rgba(255, 255, 255, ${flashOpacity.current * 0.15})`;
      ctx.fillRect(0, 0, width, height);
      flashOpacity.current -= 0.05;
    }

    requestRef.current = requestAnimationFrame(draw);
  }, []);

  useEffect(() => {
    const handleResize = () => {
      if (canvasRef.current) {
        canvasRef.current.width = window.innerWidth;
        canvasRef.current.height = window.innerHeight;
      }
    };
    window.addEventListener('resize', handleResize);
    handleResize();

    requestRef.current = requestAnimationFrame(draw);
    return () => {
      window.removeEventListener('resize', handleResize);
      if (requestRef.current) cancelAnimationFrame(requestRef.current);
    };
  }, [draw]);

  useEffect(() => {
    const handleGlobalPointer = (e: PointerEvent) => {
      const target = e.target as HTMLElement;
      if (target.closest('.shape-btn')) return;
      if (target.closest('button')) return;
      if (target.closest('input')) return;

      if (gameState === 'PLAYING' || gameState === 'START') {
        handleInput(e);
      }
    };

    window.addEventListener('pointerdown', handleGlobalPointer);
    return () => {
      window.removeEventListener('pointerdown', handleGlobalPointer);
    };
  }, [gameState, handleInput]);

  return (
    <div
      className="relative w-full h-screen bg-[#050505] overflow-hidden select-none touch-none font-sans text-white"
    >
      <canvas
        ref={canvasRef}
        className="absolute inset-0 w-full h-full"
        style={{ touchAction: 'manipulation' }}
      />

      {/* UI Layer */}
      <div className="absolute inset-0 flex flex-col items-center justify-between py-12 pointer-events-none">
        {/* Top: Score */}
        <div className="flex flex-col items-center">
          <motion.div
            key={score}
            initial={{ opacity: 0, y: -10 }}
            animate={{ opacity: 1, y: 0 }}
            className="text-6xl font-light tracking-tighter opacity-80"
          >
            {score}
          </motion.div>
          {gameState === 'PLAYING' && (
            <div className="text-[10px] uppercase tracking-[0.3em] opacity-30 mt-2">
              Best {bestScore}
            </div>
          )}
        </div>

        {/* Center: Feedback */}
        <div className="relative flex items-center justify-center">
          <AnimatePresence mode="wait">
            {feedback && (
              <motion.div
                key={feedback}
                initial={{ opacity: 0, scale: 0.8 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={{ opacity: 0, scale: 1.1 }}
                className={`text-xs uppercase tracking-[0.5em] font-medium ${feedback === 'PERFECT' ? 'text-white' : 'text-white/40'}`}
              >
                {feedback}
              </motion.div>
            )}
          </AnimatePresence>
        </div>

        {/* Bottom: Branding */}
        <div className="flex flex-col items-center gap-4">
          <div className="text-[10px] uppercase tracking-[0.2em] opacity-20">
            Created by <a href="https://www.ayteelabs.com" target="_blank" rel="noopener noreferrer" className="hover:opacity-100 transition-opacity pointer-events-auto">AyTee Labs</a>
          </div>
        </div>
      </div>

      {/* Overlays */}
      <AnimatePresence>
        {gameState === 'START' && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="absolute inset-0 flex flex-col items-center justify-center bg-black/40 backdrop-blur-sm z-50"
          >
            <h1 className="text-7xl sm:text-8xl font-light tracking-tighter mb-4">Fold</h1>
            <p className="text-xs uppercase tracking-[0.4em] opacity-40 mb-12">Judgment & Compression</p>

            {/* Shape Selector */}
            <div className="flex gap-6 mb-12 pointer-events-auto">
              {(['CIRCLE', 'SQUARE', 'TRIANGLE', 'STAR'] as ShapeType[]).map((s) => (
                <button
                  key={s}
                  onClick={() => setShape(s)}
                  className={`shape-btn w-10 h-10 flex items-center justify-center rounded-full border transition-all duration-300 ${
                    shape === s ? 'bg-white border-white' : 'bg-white/5 border-white/10 hover:border-white/30'
                  }`}
                >
                  <div
                    className={`w-3 h-3 ${shape === s ? 'bg-black' : 'bg-white/40'} ${
                      s === 'SQUARE' ? '' :
                      s === 'CIRCLE' ? 'rounded-full' :
                      s === 'TRIANGLE' ? 'clip-triangle' : 'clip-star'
                    }`}
                    style={{
                      clipPath: s === 'TRIANGLE'
                        ? 'polygon(50% 0%, 0% 100%, 100% 100%)'
                        : s === 'STAR'
                        ? 'polygon(50% 0%, 61% 35%, 98% 35%, 68% 57%, 79% 91%, 50% 70%, 21% 91%, 32% 57%, 2% 35%, 39% 35%)'
                        : 'none'
                    }}
                  />
                </button>
              ))}
            </div>

            <div className="text-[11px] uppercase tracking-[0.2em] opacity-60 animate-pulse">
              Tap to Begin
            </div>
          </motion.div>
        )}

        {gameState === 'GAMEOVER' && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="absolute inset-0 flex flex-col items-center justify-center bg-black/60 backdrop-blur-md z-50 px-4 py-10 overflow-y-auto"
          >
            <div className="text-[10px] uppercase tracking-[0.5em] opacity-40 mb-2">Final Score</div>
            <div className="text-8xl sm:text-9xl font-light tracking-tighter mb-8">{score}</div>

            <div className="flex flex-col items-center gap-2 mb-8">
              <div className="text-[10px] uppercase tracking-[0.3em] opacity-30">Best</div>
              <div className="text-2xl font-light">{bestScore}</div>
            </div>

            <div className="w-full max-w-sm mb-6 pointer-events-auto">
              <div className="text-[10px] uppercase tracking-[0.25em] text-white/40 mb-3 text-center">
                Submit your score
              </div>

              <div className="flex flex-col sm:flex-row gap-3">
                <input
                  type="text"
                  value={playerName}
                  onChange={(e) => setPlayerName(e.target.value)}
                  maxLength={12}
                  placeholder="Your name"
                  className="flex-1 bg-white/10 border border-white/10 rounded-2xl px-4 py-3 outline-none text-white placeholder:text-white/30"
                  disabled={isSubmittingScore || scoreSubmitted}
                />
                <button
                  onClick={handleSubmitScore}
                  disabled={isSubmittingScore || scoreSubmitted || playerName.trim().length < 2 || score <= 0}
                  className="px-5 py-3 bg-white text-black rounded-2xl font-semibold disabled:opacity-50 w-full sm:w-auto"
                >
                  {scoreSubmitted ? 'Done' : isSubmittingScore ? 'Saving...' : 'Submit'}
                </button>
              </div>

              {leaderboardError && (
                <p className="text-red-300 text-xs mt-3 text-center">{leaderboardError}</p>
              )}
            </div>

            {/* Shape Selector in Game Over */}
            <div className="flex gap-6 mb-8 pointer-events-auto">
              {(['CIRCLE', 'SQUARE', 'TRIANGLE', 'STAR'] as ShapeType[]).map((s) => (
                <button
                  key={s}
                  onClick={() => setShape(s)}
                  className={`shape-btn w-10 h-10 flex items-center justify-center rounded-full border transition-all duration-300 ${
                    shape === s ? 'bg-white border-white' : 'bg-white/5 border-white/10 hover:border-white/30'
                  }`}
                >
                  <div
                    className={`w-3 h-3 ${shape === s ? 'bg-black' : 'bg-white/40'} ${
                      s === 'SQUARE' ? '' :
                      s === 'CIRCLE' ? 'rounded-full' :
                      s === 'TRIANGLE' ? 'clip-triangle' : 'clip-star'
                    }`}
                    style={{
                      clipPath: s === 'TRIANGLE'
                        ? 'polygon(50% 0%, 0% 100%, 100% 100%)'
                        : s === 'STAR'
                        ? 'polygon(50% 0%, 61% 35%, 98% 35%, 68% 57%, 79% 91%, 50% 70%, 21% 91%, 32% 57%, 2% 35%, 39% 35%)'
                        : 'none'
                    }}
                  />
                </button>
              ))}
            </div>

            <div className="w-full max-w-sm mb-8 pointer-events-auto">
              <div className="flex items-center justify-between mb-3">
                <span className="text-[10px] uppercase tracking-[0.25em] text-white/40">
                  Global Top 100
                </span>
                <span className="text-[10px] uppercase tracking-[0.25em] text-white/25">
                  Name / Score
                </span>
              </div>

              <div className="max-h-56 sm:max-h-72 overflow-y-auto rounded-3xl border border-white/10 bg-white/5">
                {leaderboard.length === 0 ? (
                  <div className="p-6 text-center text-white/40 text-sm">
                    No scores yet
                  </div>
                ) : (
                  <div className="divide-y divide-white/5">
                    {leaderboard.map((entry, index) => (
                      <div
                        key={entry.id}
                        className="grid grid-cols-[56px_1fr_auto] items-center gap-3 px-4 py-3"
                      >
                        <span className="text-sm text-white/40 tabular-nums">
                          #{index + 1}
                        </span>
                        <span className="text-sm font-medium truncate text-white">
                          {entry.name}
                        </span>
                        <span className="text-sm tabular-nums text-white/80">
                          {entry.score}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>

            <button
              onClick={resetGame}
              className="pointer-events-auto px-10 py-4 bg-white text-black rounded-full text-sm tracking-widest uppercase hover:opacity-80 transition-all duration-300"
            >
              Try Again
            </button>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Global Styles */}
      <style dangerouslySetInnerHTML={{ __html: `
        @import url('https://fonts.googleapis.com/css2?family=Inter:wght@200;300;400;500&display=swap');
        body {
          margin: 0;
          padding: 0;
          background: #050505;
          font-family: 'Inter', -apple-system, BlinkMacSystemFont, sans-serif;
          overflow: hidden;
          user-select: none;
          -webkit-tap-highlight-color: transparent;
        }
        .clip-triangle { clip-path: polygon(50% 0%, 0% 100%, 100% 100%); }
        .clip-star { clip-path: polygon(50% 0%, 61% 35%, 98% 35%, 68% 57%, 79% 91%, 50% 70%, 21% 91%, 32% 57%, 2% 35%, 39% 35%); }
      `}} />
    </div>
  );
}