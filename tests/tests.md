# Test Suite Documentation

**Status:** 33 passing / 6 failing (85% pass rate)

**Last Updated:** 2024-12-30

## Test Files Overview

- `lib.blockchain.test.ts` - Core blockchain operations (getBaseFee, hasRole, contract deployment)
- `lib.blockchain.mint.test.ts` - Token minting and burning on local Hardhat
- `lib.safe.test.ts` - Safe wallet address generation and deployment
- `lib.safe.chiado.test.ts` - Safe wallet tests on Gnosis Chiado testnet
- `lib.token.factory.test.ts` - TokenFactory CREATE2 deterministic deployment
- `lib.token.test.ts` - Token class operations and Safe wallet integration

---

## lib.blockchain.test.ts

✅ Core blockchain functionality tests

- ✅ should return baseFee
- ✅ hasRole
- ✅ deployContract, mintTokens, getBalance
- ✅ deployContract, fails to mint if not enough ETH

---

## lib.blockchain.mint.test.ts

✅ Token minting operations

- ✅ mintTokens and burnTokens work on local Hardhat

---

## lib.safe.test.ts

✅ Safe wallet address generation and deployment (localhost)

- ✅ getSAFEAddress returns deterministic address for same Discord user ID
- ✅ getSAFEAddress returns different addresses for different Discord user IDs
- ✅ getSAFEAddress returns valid Ethereum address format
- ✅ getSAFEAddress throws error without required environment variables
- ✅ deploySAFE deploys a Safe successfully (requires Safe contracts)
- ✅ deploySAFE is idempotent (requires Safe contracts)
- ✅ ERC20 transfer: mint to discord:12345 Safe and transfer to discord:45678 Safe
- ✅ execTransaction
- ✅ INFO: Safe deployment requirements

---

## lib.safe.chiado.test.ts

⚠️ Safe wallet tests on Gnosis Chiado testnet (external network)

- ✅ getOwners (nested in other tests)
- ✅ getThreshold (nested in other tests)
- ❌ Safe v1.3.0 - Prediction matches actual deployment on Gnosis Chiado _(network timeout)_
- ❌ Safe v1.3.0 - Reuse already deployed Safe instead of redeploying _(network timeout)_
- ✅ Safe v1.3.0 - Different users get different addresses
- ✅ Safe v1.3.0 - Same user always gets same address (deterministic)

---

## lib.token.factory.test.ts

✅ TokenFactory CREATE2 deterministic deployment

- ✅ TokenFactory - Same parameters produce same address (deterministic)
- ✅ TokenFactory - Different names produce different addresses
- ✅ TokenFactory - Different symbols produce different addresses
- ✅ TokenFactory - Deployer has MINTER_ROLE on deployed token

---

## lib.token.test.ts

⚠️ Token class with Safe wallet integration

- ✅ Token constructor - basic initialization
- ✅ Token constructor - with private key and token address
- ✅ Token.deployToken() - deploys new token
- ✅ Token.deployToken() - deployment with same params uses CREATE2
- ✅ Token.getUserAddress() - returns Safe address for provider identifier
- ✅ Token.mintTo() and getBalance() - mint to Safe address
- ✅ Token.burnFrom() - burn tokens from Safe
- ❌ Token.transfer() - transfer between Safe wallets with auto-deploy _(Safe address prediction
  mismatch)_
- ✅ Token.isDeployed() - checks if Safe wallet is deployed
- ❌ Token.getSafeOwners() - returns owners of Safe wallet _(Safe not deployed at expected address)_
  --> this test shouldn't depend on expected address. Just use the actual address and make sure you
  can get the owners are the right ones.
- ❌ Token.addMinter() and removeMinter() - manage minter role _(grantRole reverts with internal
  error)_ --> this should be fixed.
- ✅ Token.transfer() - throws error for plain address
- ✅ Token operations - throws error when token not deployed
- ✅ Identifier parsing - handles various formats

---

## Known Issues

### 1. Safe Address Prediction Mismatch (localhost)

**Affected Tests:** Token.transfer(), Token.getSafeOwners()

**Issue:** On localhost, the predicted Safe address doesn't match the actual deployed address due to
Safe version differences. Tokens minted to predicted address become orphaned when Safe is deployed
at a different address.

**Workaround:** Deploy Safe before minting tokens. Make sure it works. Make sure predicted address
matches. No reason it shouldn't match. Make sure you use the right version for localhost. Stop the
tests early on if this doesn't work.

### 2. Token Role Management

**Affected Tests:** Token.addMinter()

**Issue:** `grantRole()` reverts with "Internal error" when trying to grant MINTER_ROLE to a Safe
address.

**Status:** Under investigation - may be related to access control or Safe contract interaction.

### 3. External Network Tests

**Affected Tests:** Gnosis Chiado tests

**Issue:** Tests timeout when connecting to external networks (expected behavior for CI/CD).

**Workaround:** By default, only use the local chain. Create separate tests for different test chain
(e.g. deno task test:chiado, deno task test:base_sepolia).

---

## Running Tests

```bash
# Run all tests
deno test -A --env-file=.env.test

# Run specific test file
deno test -A --env-file=.env.test tests/lib.token.test.ts

# Run with localhost blockchain
bash examples/localhost/start_localchain.sh &
deno test -A --env-file=.env.test

# Filter specific test
deno test -A --env-file=.env.test --filter "mintTokens"
```

## Test Environment Setup

Required environment variables in `.env.test`:

- `PRIVATE_KEY` - Hardhat account #0 private key
- `BACKUP_PRIVATE_KEY` - Hardhat account #1 private key
- `CHAIN` - Target blockchain (localhost, celo, base, etc.)
- `SAFE_SINGLETON_ADDRESS` - Safe singleton contract address
- `SAFE_FALLBACK_HANDLER_ADDRESS` - Safe fallback handler address
- `SAFE_PROXY_FACTORY_ADDRESS` - Safe proxy factory address
- `BURNABLE_TOKEN_FACTORY_ADDRESS_LOCALHOST` - Token factory address

## Test Coverage

### Blockchain Operations ✅

- Fee estimation
- Role-based access control
- Contract deployment
- Token minting and burning

### Safe Wallet Operations ⚠️

- Address prediction (deterministic)
- Safe deployment (CREATE2)
- Multi-signature operations
- Cross-chain compatibility

### Token Operations ⚠️

- ERC20 token deployment (CREATE2)
- Minting to Safe addresses
- Burning from Safe addresses
- Transfer between Safes
- Role management (MINTER_ROLE)

### Identifier Resolution ✅

- Discord ID → Safe address
- Email → Safe address
- Plain Ethereum addresses
- Mixed identifier formats
