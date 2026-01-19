# Token Factory - Localhost Example

This example demonstrates how to use the Token Factory on a local Ethereum blockchain.

## Prerequisites

- Deno runtime installed
- Node.js and npm installed (for Hardhat)
- Contracts compiled (run once): `cd hardhat && npx hardhat compile`

## Quick Start

### 0. Compile Contracts (First Time Only)

```bash
cd hardhat
npx hardhat compile
cd ..
```

### 1. Start the Local Blockchain

The script will:
- Start a local Hardhat node
- Deploy Safe contracts (Singleton, ProxyFactory, FallbackHandler)
- Generate a deployer private key and save it to `.privatekey`
- Fund the deployer address with native tokens (ETH)

```bash
cd examples/localhost
./start_localchain.sh
```

The script will output the deployer address and its balance. Keep the terminal open as the blockchain needs to keep running.

### 2. Run the Example

In a new terminal:

```bash
cd examples/localhost
deno run --allow-all run.ts
```

## What the Example Does

The `run.ts` script demonstrates the complete Token Factory workflow:

1. **Deploy Token** - Creates a new ERC20 token called "Community Token" (CT)
2. **Mint Tokens** - Mints 10 tokens to `discord:12345`
3. **Transfer Tokens** - Transfers 5 tokens from `discord:12345` to `discord:6789`
4. **Burn Tokens** - Burns the remaining 5 tokens from `discord:12345`
5. **Show Balances** - Displays final balances for all accounts

## Understanding the Code

### Safe Wallet Integration

The Token Factory uses Safe (Gnosis Safe) wallets for user accounts:

```ts
// Get the Safe address for a Discord user
const address = token.getUserAddress("discord", "12345");
// Returns: 0x... (deterministic address)
```

Safe wallets are deployed automatically when needed:
```ts
// Transfer will auto-deploy the sender's Safe if not deployed yet
await token.transfer("discord:12345", "discord:6789", 5);
```

### Identifier Formats

You can use three types of identifiers:

1. **Discord users**: `discord:123456789`
2. **Email addresses**: `email:user@example.com`
3. **Plain addresses**: `0x1234...5678`

### Token Operations

```ts
// Mint tokens (only by minter role)
await token.mintTo(amount, "discord:12345");

// Burn tokens (requires approval)
await token.burnFrom(amount, "discord:12345");

// Transfer between users
await token.transfer("discord:12345", "email:test@test.com", amount);

// Check balance
const balance = await token.getBalance("discord:12345");
```

## Architecture

```
┌─────────────────────────────────────────────────────┐
│                  Token Factory                       │
├─────────────────────────────────────────────────────┤
│                                                      │
│  ERC20 Token (BurnableToken)                        │
│  ├─ Standard ERC20 functions                        │
│  ├─ Burn function                                   │
│  └─ Role-based access control (MINTER_ROLE)         │
│                                                      │
│  Safe Wallets (Gnosis Safe)                         │
│  ├─ One per user (discord:id or email:address)      │
│  ├─ Deterministic addresses (CREATE2)               │
│  ├─ Owned by deployer (gas payment)                 │
│  └─ Auto-deployed when first needed                 │
│                                                      │
└─────────────────────────────────────────────────────┘
```

## Key Concepts

### 1. Centralized Trust Model

The Token Factory uses a "benevolent dictator" model:
- The deployer controls all Safe wallets
- The deployer pays for all gas fees
- The community trusts the deployer to act fairly
- Anyone can fork if they disagree

### 2. Deterministic Addresses

User addresses are deterministic and predictable:
```ts
getSAFEAddress("discord", "12345", "localhost")
// Always returns the same address for this user
```

### 3. Gas Payment

All transactions are paid by the deployer:
- Minting: Deployer pays gas
- Burning: Deployer pays gas (executes burnFrom)
- Transfers: Deployer pays gas (executes via Safe)

## Troubleshooting

### "Insufficient funds" error

Make sure:
1. The local blockchain is running (`./start_localchain.sh`)
2. The deployer address has ETH (automatically funded on localhost)

### "Private key not found"

Run `./start_localchain.sh` first to generate the `.privatekey` file.

### "Safe contracts not deployed"

The `start_localchain.sh` script deploys Safe contracts automatically. If you see this error:
1. Stop the blockchain (Ctrl+C)
2. Run `./start_localchain.sh` again

## Next Steps

- Try the Base Sepolia example: `../base_sepolia/`
- Modify `run.ts` to test different scenarios
- Integrate into your Discord bot or web app

## Learn More

- [Token Factory Documentation](../../README.md)
- [Safe Documentation](https://docs.safe.global/)
- [ERC20 Token Standard](https://eips.ethereum.org/EIPS/eip-20)
