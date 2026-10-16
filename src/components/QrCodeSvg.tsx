import React from 'react';

interface QrCodeProps {
  value: string;
  size?: number;
  className?: string;
}

// Pseudo-random deterministic grid generator for realistic visual QR code matrix
export const QrCodeSvg: React.FC<QrCodeProps> = ({ value, size = 180, className = '' }) => {
  // Generate a deterministic 25x25 matrix based on value hash
  const gridSize = 25;
  const cells: boolean[][] = Array.from({ length: gridSize }, () => Array(gridSize).fill(false));

  // Function to draw finder patterns (the three large corner squares)
  const drawFinderPattern = (startRow: number, startCol: number) => {
    for (let r = 0; r < 7; r++) {
      for (let c = 0; c < 7; c++) {
        const isBorder = r === 0 || r === 6 || c === 0 || c === 6;
        const isInner = r >= 2 && r <= 4 && c >= 2 && c <= 4;
        cells[startRow + r][startCol + c] = isBorder || isInner;
      }
    }
  };

  drawFinderPattern(0, 0); // Top-left
  drawFinderPattern(0, gridSize - 7); // Top-right
  drawFinderPattern(gridSize - 7, 0); // Bottom-left

  // Timing patterns
  for (let i = 8; i < gridSize - 8; i++) {
    cells[6][i] = i % 2 === 0;
    cells[i][6] = i % 2 === 0;
  }

  // Generate data bits based on simple hash of string
  let hash = 0;
  for (let i = 0; i < value.length; i++) {
    hash = (hash << 5) - hash + value.charCodeAt(i);
    hash |= 0;
  }

  for (let r = 0; r < gridSize; r++) {
    for (let c = 0; c < gridSize; c++) {
      // Skip finder pattern zones
      const inTopLeft = r < 8 && c < 8;
      const inTopRight = r < 8 && c >= gridSize - 8;
      const inBottomLeft = r >= gridSize - 8 && c < 8;
      const inTiming = (r === 6 && c >= 8 && c < gridSize - 8) || (c === 6 && r >= 8 && r < gridSize - 8);

      if (inTopLeft || inTopRight || inBottomLeft || inTiming) continue;

      // Seed cell with hash-based pseudo randomness
      const seed = Math.sin((r * 31 + c * 17 + hash) % 1000) * 10000;
      cells[r][c] = (seed - Math.floor(seed)) > 0.46;
    }
  }

  const cellSize = size / gridSize;

  return (
    <div className={`relative inline-flex items-center justify-center p-3 bg-white rounded-xl shadow-xs border border-slate-200 ${className}`}>
      <svg
        width={size}
        height={size}
        viewBox={`0 0 ${size} ${size}`}
        className="shape-rendering-crispEdges"
      >
        <rect width={size} height={size} fill="#ffffff" />
        {cells.map((row, r) =>
          row.map((active, c) =>
            active ? (
              <rect
                key={`${r}-${c}`}
                x={c * cellSize}
                y={r * cellSize}
                width={cellSize}
                height={cellSize}
                fill="#0f172a"
              />
            ) : null
          )
        )}
      </svg>
      {/* Center PIX icon emblem */}
      <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
        <div className="w-9 h-9 bg-white rounded-md shadow-xs border border-slate-100 flex items-center justify-center p-1">
          <div className="w-full h-full bg-emerald-600 rounded flex items-center justify-center text-white font-bold text-[10px] tracking-wider">
            PIX
          </div>
        </div>
      </div>
    </div>
  );
};
