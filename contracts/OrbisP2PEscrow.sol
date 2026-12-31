// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

/**
 * @title OrbisP2PEscrow
 * @notice Contrato inteligente de custodia no-custodial para intercambios P2P en redes EVM
 *         (Ethereum, BNB Smart Chain, Polygon).
 *         Nota: Este contrato debe auditarse de forma independiente y probarse en testnet
 *         (Sepolia, BSC Testnet, Amoy) antes de desplegarse en mainnet.
 */
interface IERC20Minimal {
    function transfer(address to, uint256 value) external returns (bool);
    function transferFrom(address from, address to, uint256 value) external returns (bool);
}

contract OrbisP2PEscrow {
    enum TradeStatus {
        Funded,
        Completed,
        Refunded,
        Disputed
    }

    struct Trade {
        address seller;
        address buyer;
        address token; // address(0) para moneda nativa (ETH, BNB, POL)
        uint256 amount;
        uint256 feeAmount;
        uint64 deadline;
        TradeStatus status;
    }

    address public owner;
    address public feeRecipient;
    uint16 public feeBps; // Ejemplo: 25 = 0.25% (máximo 500 = 5%)
    uint256 public nextTradeId;
    uint256 private _locked = 1;

    mapping(uint256 => Trade) public trades;

    event TradeCreated(
        uint256 indexed tradeId,
        address indexed seller,
        address indexed buyer,
        address token,
        uint256 amount,
        uint256 feeAmount,
        uint64 deadline
    );
    event TradeReleased(uint256 indexed tradeId, address indexed buyer, uint256 netAmount, uint256 feeAmount);
    event TradeRefunded(uint256 indexed tradeId, address indexed seller, uint256 amount);
    event TradeDisputed(uint256 indexed tradeId, address indexed caller);
    event FeeConfigUpdated(uint16 feeBps, address feeRecipient);

    modifier onlyOwner() {
        require(msg.sender == owner, "ONLY_OWNER");
        _;
    }

    modifier nonReentrant() {
        require(_locked == 1, "REENTRANCY");
        _locked = 2;
        _;
        _locked = 1;
    }

    constructor(address _feeRecipient, uint16 _feeBps) {
        require(_feeRecipient != address(0), "ZERO_RECIPIENT");
        require(_feeBps <= 500, "FEE_TOO_HIGH");
        owner = msg.sender;
        feeRecipient = _feeRecipient;
        feeBps = _feeBps;
    }

    function setFeeConfig(uint16 _feeBps, address _feeRecipient) external onlyOwner {
        require(_feeRecipient != address(0), "ZERO_RECIPIENT");
        require(_feeBps <= 500, "FEE_TOO_HIGH");
        feeBps = _feeBps;
        feeRecipient = _feeRecipient;
        emit FeeConfigUpdated(_feeBps, _feeRecipient);
    }

    function createNativeTrade(address buyer, uint64 timeoutSeconds)
        external
        payable
        nonReentrant
        returns (uint256 tradeId)
    {
        require(buyer != address(0) && buyer != msg.sender, "INVALID_BUYER");
        require(msg.value > 0, "ZERO_VALUE");
        require(timeoutSeconds >= 600 && timeoutSeconds <= 7 days, "INVALID_TIMEOUT");

        uint256 feeAmount = (msg.value * feeBps) / 10_000;
        uint64 deadline = uint64(block.timestamp) + timeoutSeconds;

        tradeId = ++nextTradeId;
        trades[tradeId] = Trade({
            seller: msg.sender,
            buyer: buyer,
            token: address(0),
            amount: msg.value,
            feeAmount: feeAmount,
            deadline: deadline,
            status: TradeStatus.Funded
        });

        emit TradeCreated(tradeId, msg.sender, buyer, address(0), msg.value, feeAmount, deadline);
    }

    function createErc20Trade(
        address buyer,
        address token,
        uint256 amount,
        uint64 timeoutSeconds
    ) external nonReentrant returns (uint256 tradeId) {
        require(buyer != address(0) && buyer != msg.sender, "INVALID_BUYER");
        require(token != address(0), "INVALID_TOKEN");
        require(amount > 0, "ZERO_AMOUNT");
        require(timeoutSeconds >= 600 && timeoutSeconds <= 7 days, "INVALID_TIMEOUT");

        uint256 feeAmount = (amount * feeBps) / 10_000;
        uint64 deadline = uint64(block.timestamp) + timeoutSeconds;

        require(IERC20Minimal(token).transferFrom(msg.sender, address(this), amount), "TRANSFER_FROM_FAILED");

        tradeId = ++nextTradeId;
        trades[tradeId] = Trade({
            seller: msg.sender,
            buyer: buyer,
            token: token,
            amount: amount,
            feeAmount: feeAmount,
            deadline: deadline,
            status: TradeStatus.Funded
        });

        emit TradeCreated(tradeId, msg.sender, buyer, token, amount, feeAmount, deadline);
    }

    /// @notice El vendedor libera los fondos en custodia al comprador tras confirmar la contraparte.
    function releaseTrade(uint256 tradeId) external nonReentrant {
        Trade storage t = trades[tradeId];
        require(t.status == TradeStatus.Funded, "NOT_FUNDED");
        require(msg.sender == t.seller, "ONLY_SELLER");

        t.status = TradeStatus.Completed;
        uint256 netAmount = t.amount - t.feeAmount;

        if (t.token == address(0)) {
            _sendNative(t.buyer, netAmount);
            if (t.feeAmount > 0) _sendNative(feeRecipient, t.feeAmount);
        } else {
            require(IERC20Minimal(t.token).transfer(t.buyer, netAmount), "BUYER_TRANSFER_FAILED");
            if (t.feeAmount > 0) {
                require(IERC20Minimal(t.token).transfer(feeRecipient, t.feeAmount), "FEE_TRANSFER_FAILED");
            }
        }

        emit TradeReleased(tradeId, t.buyer, netAmount, t.feeAmount);
    }

    /// @notice Reembolsa al vendedor una vez vencido el plazo si no se liberó ni disputó.
    function refundExpired(uint256 tradeId) external nonReentrant {
        Trade storage t = trades[tradeId];
        require(t.status == TradeStatus.Funded, "NOT_FUNDED");
        require(block.timestamp >= t.deadline, "NOT_EXPIRED");
        require(msg.sender == t.seller, "ONLY_SELLER");

        t.status = TradeStatus.Refunded;
        if (t.token == address(0)) {
            _sendNative(t.seller, t.amount);
        } else {
            require(IERC20Minimal(t.token).transfer(t.seller, t.amount), "REFUND_TRANSFER_FAILED");
        }
        emit TradeRefunded(tradeId, t.seller, t.amount);
    }

    function openDispute(uint256 tradeId) external {
        Trade storage t = trades[tradeId];
        require(t.status == TradeStatus.Funded, "NOT_FUNDED");
        require(msg.sender == t.seller || msg.sender == t.buyer, "NOT_PARTICIPANT");
        t.status = TradeStatus.Disputed;
        emit TradeDisputed(tradeId, msg.sender);
    }

    /// @notice Resolución administrativa únicamente para operaciones en estado de disputa.
    function resolveDispute(uint256 tradeId, bool releaseToBuyer) external onlyOwner nonReentrant {
        Trade storage t = trades[tradeId];
        require(t.status == TradeStatus.Disputed, "NOT_DISPUTED");

        if (releaseToBuyer) {
            t.status = TradeStatus.Completed;
            uint256 netAmount = t.amount - t.feeAmount;
            if (t.token == address(0)) {
                _sendNative(t.buyer, netAmount);
                if (t.feeAmount > 0) _sendNative(feeRecipient, t.feeAmount);
            } else {
                require(IERC20Minimal(t.token).transfer(t.buyer, netAmount), "BUYER_TRANSFER_FAILED");
                if (t.feeAmount > 0) {
                    require(IERC20Minimal(t.token).transfer(feeRecipient, t.feeAmount), "FEE_TRANSFER_FAILED");
                }
            }
            emit TradeReleased(tradeId, t.buyer, netAmount, t.feeAmount);
        } else {
            t.status = TradeStatus.Refunded;
            if (t.token == address(0)) {
                _sendNative(t.seller, t.amount);
            } else {
                require(IERC20Minimal(t.token).transfer(t.seller, t.amount), "REFUND_TRANSFER_FAILED");
            }
            emit TradeRefunded(tradeId, t.seller, t.amount);
        }
    }

    function _sendNative(address to, uint256 value) private {
        (bool ok, ) = to.call{value: value}("");
        require(ok, "NATIVE_TRANSFER_FAILED");
    }
}
