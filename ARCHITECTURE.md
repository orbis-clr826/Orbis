# Orbis — Arquitectura de la Plataforma Global P2P

## 1. Visión general

Orbis es una plataforma modular para intercambio de monedas virtuales entre personas (P2P) y consulta de mercados en tiempo real, construida sobre:

- **Frontend:** React 19 + TypeScript + Vite + Tailwind CSS v4 + Recharts.
- **Backend API (`server.ts`):** Express con caché en memoria, proxy de precios en vivo (CoinGecko / Binance), consulta de saldos on-chain multi-red y verificador real de transacciones en blockchain.
- **Base de datos y Autenticación:** Firebase Firestore (Enterprise) + Firebase Authentication (Google y Correo/Contraseña con verificación y recuperación).
- **Custodia on-chain (EVM):** Contrato inteligente `contracts/OrbisP2PEscrow.sol` preparado para auditoría y despliegue en Ethereum, BNB Smart Chain y Polygon.

## 2. Módulos y estructura del proyecto

- `src/config/networks.ts`: Registro extensible de redes blockchain (`ethereum`, `bsc`, `polygon`, `bitcoin`, `solana`), RPCs públicos, exploradores y monedas soportadas. Para agregar una nueva red o token basta añadir una entrada al registro.
- `src/lib/wallets.ts`: Descubrimiento EIP-6963 / EIP-1193 (MetaMask, Rabby, Coinbase Wallet, Trust Wallet, Binance Web3 Wallet), Solana (Phantom, Solflare), conexión de cualquier dirección pública y envío directo firmado por la billetera del usuario.
- `src/lib/risk.ts`: Detección automática de ofertas sospechosas por desviación de precio frente al mercado en vivo (>20%) y cálculo transparente de comisiones.
- `src/lib/p2p.ts`: Ciclo completo de ofertas P2P, contrapropuestas, verificación blockchain (`POST /api/verify-tx`), reputación, calificaciones, bloqueos, reportes y configuración administrativa.
- `src/components/AuthModal.tsx`: Inicio de sesión, registro con correo electrónico, envío de correo de verificación y recuperación de contraseña.
- `src/components/P2pMarketView.tsx`: Mercado público P2P con buscador, filtros por red/moneda/estado, publicación de ofertas (incluye opción destacada), contrapropuestas, flujo de verificación on-chain en 2 pasos, calificaciones y denuncias.
- `src/components/AccountPanelView.tsx`: Panel personal del usuario con perfil, reputación recibida, usuarios bloqueados, ofertas publicadas/aceptadas, intercambios pendientes/completados, historial y billeteras conectadas.
- `src/components/AdminView.tsx`: Panel exclusivo para administradores (gestión de usuarios/suspensiones, moderación de ofertas, resolución de reportes, comisiones, monedas/redes activas y métricas globales).
- `contracts/OrbisP2PEscrow.sol`: Contrato Solidity 0.8.20 no-custodial con protección contra reentrada, comisiones configurables en puntos básicos (`feeBps`), reembolso por vencimiento y resolución de disputas.

## 3. Modelo de datos en Firestore

- `/users/{userId}` — Perfil privado del usuario (solo propietario / admin).
- `/publicProfiles/{userId}` — Tarjeta pública de reputación sin correo electrónico ni datos personales.
- `/users/{userId}/balances/{symbol}` — Saldos de la billetera virtual de práctica.
- `/users/{userId}/transactions/{txId}` — Libro contable inmutable de movimientos virtuales.
- `/users/{userId}/orders/{orderId}` — Órdenes límite con bloqueo de estado terminal.
- `/users/{userId}/wallets/{walletId}` — Direcciones públicas externas vinculadas.
- `/users/{userId}/reviews/{reviewId}` — Calificaciones y reseñas recibidas.
- `/p2pOffers/{offerId}` — Ofertas P2P públicas con términos, hashes de transacción, estado de verificación y alertas de riesgo.
- `/p2pOffers/{offerId}/proposals/{proposalId}` — Contrapropuestas enviadas a una oferta abierta.
- `/reports/{reportId}` — Denuncias de ofertas o usuarios revisadas por administradores.
- `/platformConfig/settings` — Parámetros globales de comisiones y redes/monedas activas.

## 4. Endpoints del backend (`server.ts`)

- `GET /api/prices`: Cotizaciones en vivo (CoinGecko con respaldo Binance y caché de 25 s).
- `GET /api/chart/:coinId?days=1|7|30|90|365`: Serie histórica de precios.
- `GET /api/orderbook/:symbol`: Libro de referencia anclado al precio actual.
- `GET /api/wallet-balance?network=...&address=...`: Consulta real on-chain en Ethereum, BNB Smart Chain, Polygon, Bitcoin y Solana.
- `POST /api/verify-tx`: Verifica realmente en la blockchain un hash de transacción (estado confirmado, remitente, destinatario y monto mínimo).

## 5. Activación de Correo/Contraseña en Firebase

El proyecto ya tiene configurado Google Sign-In. Para habilitar registro por correo, verificación y recuperación de contraseña:
1. Abre Firebase Console para el proyecto `logical-line-h3zd3`.
2. Ve a **Authentication → Sign-in method**.
3. Activa el proveedor **Email/Password** y guarda los cambios.

## 6. Despliegue de contrato inteligente Escrow (Opcional para producción)

1. Audita `contracts/OrbisP2PEscrow.sol` con herramientas como Slither y una auditoría externa.
2. Compila y despliega primero en testnet (Sepolia / BSC Testnet / Polygon Amoy) usando Hardhat o Foundry pasando `(feeRecipient, feeBps)`.
3. Configura `VITE_WALLETCONNECT_PROJECT_ID` (obtenido en Reown / WalletConnect Cloud) si deseas habilitar emparejamiento QR móvil de WalletConnect v2.
