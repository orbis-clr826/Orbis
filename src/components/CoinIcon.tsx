import type {AssetSymbol} from '../types';

interface CoinIconProps {
  symbol: AssetSymbol | 'VIRTUAL';
  size?: number;
  className?: string;
}

const COLORS: Record<AssetSymbol | 'VIRTUAL', string> = {
  BTC: '#F7931A',
  ETH: '#627EEA',
  BNB: '#EAB308',
  SOL: '#0F766E',
  USDC: '#2775CA',
  POL: '#8247E5',
  XRP: '#1E293B',
  ADA: '#0033AD',
  LINK: '#375BD2',
  DOT: '#E6007A',
  VIRTUAL: '#475569',
};

export function CoinIcon({symbol, size = 32, className = ''}: CoinIconProps) {
  const bg = COLORS[symbol] || '#334155';

  return (
    <span
      className={`inline-flex items-center justify-center rounded-full shrink-0 ${className}`}
      style={{width: size, height: size, backgroundColor: bg}}
      aria-hidden="true"
    >
      <svg
        width={Math.round(size * 0.58)}
        height={Math.round(size * 0.58)}
        viewBox="0 0 24 24"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
      >
        {symbol === 'BTC' && (
          <path
            d="M14.9 10.6c.7-.5 1.1-1.3 1-2.3-.2-1.8-1.6-2.5-3.9-2.6V4h-1.3v1.6H9.5V4H8.2v1.6H6v1.4h1.1c.5 0 .7.3.7.7v8.6c0 .4-.2.7-.6.7H6v1.4h2.2V20h1.3v-1.6h1.2V20H12v-1.6c2.7-.1 4.5-.9 4.7-3.2.2-1.7-.7-2.6-1.8-3v-.1zm-4.5-3.5h1.5c1.2 0 2.1.4 2.1 1.4 0 1-.8 1.5-2.1 1.5h-1.5V7.1zm1.8 9.9h-1.8v-3.5h1.8c1.5 0 2.4.5 2.4 1.7 0 1.2-.9 1.8-2.4 1.8z"
            fill="#FFFFFF"
          />
        )}
        {symbol === 'ETH' && (
          <>
            <path d="M12 2L5.5 12.2 12 16l6.5-3.8L12 2z" fill="#FFFFFF" fillOpacity="0.95" />
            <path d="M12 17.4L5.5 13.6 12 22l6.5-8.4L12 17.4z" fill="#FFFFFF" fillOpacity="0.72" />
          </>
        )}
        {symbol === 'BNB' && (
          <path
            d="M12 3.5l3.6 3.6-1.7 1.7L12 6.9 10.1 8.8 8.4 7.1 12 3.5zm0 17l-3.6-3.6 1.7-1.7 1.9 1.9 1.9-1.9 1.7 1.7L12 20.5zM5.2 10.3L6.9 12l-1.7 1.7L3.5 12l1.7-1.7zm13.6 0L20.5 12l-1.7 1.7L17.1 12l1.7-1.7zM12 9.9L14.1 12 12 14.1 9.9 12 12 9.9z"
            fill="#FFFFFF"
          />
        )}
        {symbol === 'POL' && (
          <path
            d="M16.2 8.2c-.4-.2-.9-.2-1.3 0l-2.9 1.7-2 1.1-2.9 1.7c-.4.2-.9.2-1.3 0l-2.2-1.3c-.4-.2-.7-.7-.7-1.2V7.6c0-.5.3-.9.7-1.2l2.2-1.3c.4-.2.9-.2 1.3 0l2.2 1.3c.4.2.7.7.7 1.2v1.6l2-1.1V6.5c0-.5-.3-.9-.7-1.2L8.4 3.6c-.4-.2-.9-.2-1.3 0L4.2 5.3c-.4.2-.7.7-.7 1.2v3.3c0 .5.3.9.7 1.2l2.9 1.7c.4.2.9.2 1.3 0l2.9-1.7 2-1.1 2.9-1.7c.4-.2.9-.2 1.3 0l2.2 1.3c.4.2.7.7.7 1.2v2.6c0 .5-.3.9-.7 1.2l-2.2 1.3c-.4.2-.9.2-1.3 0l-2.2-1.3c-.4-.2-.7-.7-.7-1.2v-1.6l-2 1.1v1.6c0 .5.3.9.7 1.2l2.9 1.7c.4.2.9.2 1.3 0l2.9-1.7c.4-.2.7-.7.7-1.2v-3.3c0-.5-.3-.9-.7-1.2l-2.9-1.7z"
            fill="#FFFFFF"
            transform="scale(0.86) translate(2 1.5)"
          />
        )}
        {symbol === 'SOL' && (
          <path
            d="M5.5 16.5L7.6 14h10.9l-2.1 2.5H5.5zm0-9L7.6 5h10.9l-2.1 2.5H5.5zm13 4.5L16.4 9.5H5.5L7.6 12h10.9z"
            fill="#FFFFFF"
          />
        )}
        {symbol === 'USDC' && (
          <path
            d="M12 3a9 9 0 100 18 9 9 0 000-18zm.8 14.3V19h-1.6v-1.7c-1.8-.3-3-1.3-3.1-2.9h1.8c.1.9.8 1.4 2.1 1.4 1.2 0 1.9-.5 1.9-1.3 0-.7-.5-1.1-1.9-1.4-2.2-.5-3.5-1.2-3.5-3 0-1.5 1.1-2.5 2.7-2.8V5.6h1.6v1.7c1.6.3 2.7 1.2 2.8 2.7h-1.8c-.1-.8-.7-1.3-1.8-1.3-1 0-1.7.4-1.7 1.2 0 .7.5 1.1 2 1.4 2.1.5 3.4 1.2 3.4 3.1 0 1.6-1.1 2.6-2.9 2.9z"
            fill="#FFFFFF"
          />
        )}
        {symbol === 'XRP' && (
          <path
            d="M5.2 5.5h2.4l4.4 4.3 4.4-4.3h2.4l-5.6 5.5a1.7 1.7 0 01-2.4 0L5.2 5.5zm13.6 13h-2.4L12 14.2l-4.4 4.3H5.2l5.6-5.5a1.7 1.7 0 012.4 0l5.6 5.5z"
            fill="#FFFFFF"
          />
        )}
        {symbol === 'ADA' && (
          <g fill="#FFFFFF">
            <circle cx="12" cy="12" r="2.2" />
            <circle cx="12" cy="6.2" r="1.4" />
            <circle cx="12" cy="17.8" r="1.4" />
            <circle cx="6.2" cy="12" r="1.4" />
            <circle cx="17.8" cy="12" r="1.4" />
            <circle cx="7.9" cy="7.9" r="1.1" />
            <circle cx="16.1" cy="7.9" r="1.1" />
            <circle cx="7.9" cy="16.1" r="1.1" />
            <circle cx="16.1" cy="16.1" r="1.1" />
          </g>
        )}
        {symbol === 'LINK' && (
          <path
            d="M12 3L4.5 7.3v9.4L12 21l7.5-4.3V7.3L12 3zm4.3 11.8L12 17.3l-4.3-2.5V9.2L12 6.7l4.3 2.5v5.6z"
            fill="#FFFFFF"
          />
        )}
        {symbol === 'DOT' && (
          <g fill="#FFFFFF">
            <ellipse cx="12" cy="5.2" rx="3.4" ry="2" />
            <ellipse cx="12" cy="18.8" rx="3.4" ry="2" />
            <ellipse cx="6.2" cy="8.6" rx="2" ry="3.4" transform="rotate(-60 6.2 8.6)" />
            <ellipse cx="17.8" cy="15.4" rx="2" ry="3.4" transform="rotate(-60 17.8 15.4)" />
            <ellipse cx="6.2" cy="15.4" rx="2" ry="3.4" transform="rotate(60 6.2 15.4)" />
            <ellipse cx="17.8" cy="8.6" rx="2" ry="3.4" transform="rotate(60 17.8 8.6)" />
          </g>
        )}
        {symbol === 'VIRTUAL' && (
          <path
            d="M12 4a8 8 0 100 16 8 8 0 000-16zm1 12h-2v-1.2c-1.4-.2-2.3-1-2.4-2.2h1.6c.1.6.6 1 1.6 1 .9 0 1.4-.3 1.4-.9 0-.5-.4-.8-1.5-1-1.7-.4-2.7-.9-2.7-2.3 0-1.2.8-2 2-2.2V6h2v1.2c1.2.2 2 .9 2.1 2.1h-1.6c-.1-.6-.5-.9-1.3-.9-.8 0-1.3.3-1.3.8 0 .5.4.8 1.5 1 1.7.4 2.7 1 2.7 2.4 0 1.2-.9 2.1-2.3 2.3V16z"
            fill="#FFFFFF"
          />
        )}
      </svg>
    </span>
  );
}
