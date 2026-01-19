# Token Factory - Base Sepolia Example

This example demonstrates how to use the Token Factory on the Base Sepolia testnet.

## Prerequisites

- Deno runtime installed
- Contracts compiled (run once): `cd hardhat && npx hardhat compile`

## Quick Start

```bash
# First time only: compile contracts
cd hardhat && npx hardhat compile && cd ..

# Run the example
cd examples/base_sepolia
deno run --allow-all run.ts
```

The script will:
- Create a new private key and save it in .privatekey (if needed)
- Check your deployer balance
- Deploy a new token
- Mint 10 tokens to `discord:12345`
- Transfer 5 tokens to `discord:6789`
- Burn the remaining 5 tokens
- Display final balances

## What the Example Does

The `run.ts` script demonstrates the complete Token Factory workflow on a real testnet:

1. **Balance Check** - Verifies you have enough ETH for gas
2. **Deploy Token** - Creates a new ERC20 token on Base Sepolia
3. **Mint Tokens** - Mints 10 tokens to `discord:12345`
4. **Transfer Tokens** - Transfers 5 tokens from `discord:12345` to `discord:6789`
5. **Burn Tokens** - Burns the remaining 5 tokens from `discord:12345`
6. **Show Balances** - Displays final balances for all accounts

## Base Sepolia Network Details

- **Chain ID**: 84532
- **RPC URL**: https://base-sepolia-rpc.publicnode.com
- **Block Explorer**: https://sepolia.basescan.org
- **Faucet**: https://portal.cdp.coinbase.com/products/faucet?token=ETH&network=base-sepolia

## Safe Contracts on Base Sepolia

The Safe contracts are already deployed on Base Sepolia at canonical addresses:
- **SafeL2 Singleton**: `0x41675C099F32341bf84BFc5382aF534df5C7461a`
- **SafeProxyFactory**: `0x4e1DCf7AD4e460CfD30791CCC4F9c8a4f820ec67`
- **FallbackHandler**: `0xfd0732Dc9E303f09fCEf3a7388Ad10A83459Ec99`


## Understanding Gas Costs

Typical gas costs on Base Sepolia:

| Operation | Estimated Gas | Cost (at 0.001 gwei) |
|-----------|---------------|----------------------|
| Deploy Token | ~2,500,000 | ~0.0025 ETH |
| Deploy Safe | ~300,000 | ~0.0003 ETH |
| Mint Tokens | ~100,000 | ~0.0001 ETH |
| Transfer (with Safe deploy) | ~500,000 | ~0.0005 ETH |
| Transfer (Safe exists) | ~200,000 | ~0.0002 ETH |
| Burn Tokens | ~100,000 | ~0.0001 ETH |

**Total for this example**: ~0.004 ETH

## Viewing Your Transactions

After running the example, you can view your transactions on BaseScan:

1. Copy your deployer address from the output
2. Visit: https://sepolia.basescan.org/address/YOUR_ADDRESS
3. You'll see all transactions including:
   - Token deployment
   - Safe deployments
   - Mint/transfer/burn operations

## Production Considerations

### Security

1. **Private Key Management**:
   - Never commit `.privatekey` to version control (it's in `.gitignore`)
   - Use environment variables in production: `process.env.PRIVATE_KEY`
   - Consider using a hardware wallet or key management service

2. **Backup Key**:
   - Set `BACKUP_PRIVATE_KEY` for Safe wallet recovery
   - Store it separately from the primary key
   - This key can access all user Safe wallets

### Moving to Mainnet

To use on Base Mainnet:

```ts
const token = new Token({
  name: "My Community Token",
  symbol: "MCT",
  chain: "base", // Changed from "base_sepolia"
});
```

## Contract Verification

The Token Factory can automatically verify your deployed contracts on BaseScan. Verified contracts show their source code publicly, making them more trustworthy and easier to interact with.

### How to Enable Verification

1. **Get a BaseScan API Key**:
   - Visit: https://basescan.org/myapikey
   - Sign up for a free account
   - Create a new API key

2. **Set the Environment Variable**:
   ```bash
   export ETHERSCAN_API_KEY="your_api_key_here"
   ```

3. **Run the Example**:
   ```bash
   deno run --allow-all run.ts
   ```

The contract will be automatically verified after deployment! You'll see output like:

```
Token deployed at 0x1234... (tx: 0xabcd...)
📝 Verifying contract on block explorer...
   Verification GUID: xyz123...
   Waiting for verification to complete...
   ✅ Pass - Verified
✅ Contract verification submitted successfully
   Check status at: https://sepolia.basescan.org/address/0x1234...#code
```

### What Gets Verified

When verification is enabled, the following are submitted to BaseScan:
- Contract source code (BurnableToken.sol)
- Compiler version and settings
- Constructor arguments (token name and symbol)
- Contract ABI (Application Binary Interface)

### Manual Verification

If automatic verification fails, you can verify manually:
1. Visit your contract on BaseScan
2. Click "Contract" → "Verify and Publish"
3. Use these settings:
   - Compiler: Solidity (Single file)
   - Compiler version: v0.8.28+commit.7893614a
   - License: MIT
   - Optimization: No
   - EVM Version: paris
   - Constructor Arguments: (encoded automatically)

## Troubleshooting

### "Insufficient funds" error

```
❌ Insufficient balance!
Current balance: 0 ETH
Required: ~0.01 ETH

Please fund your deployer address with Base Sepolia ETH
```

**Solution**: Get testnet ETH from the faucet and try again.

### "Rate limit exceeded"

If you're making too many requests to the RPC:
- Wait a few minutes between runs
- Consider running your own RPC node
- Use a paid RPC service like Alchemy or Infura

### Transaction stuck/pending

- Check BaseScan for transaction status
- May need to wait during network congestion
- Consider increasing gas price for faster confirmation

## Next Steps

- Try modifying amounts and user identifiers
- Deploy your own token with custom name/symbol
- Integrate into your application
- Test role management (addMinter, removeMinter)
- Explore transfer history on BaseScan

## Learn More

- [Base Documentation](https://docs.base.org/)
- [Safe Documentation](https://docs.safe.global/)
- [Token Factory Documentation](../../README.md)
- [ERC20 Token Standard](https://eips.ethereum.org/EIPS/eip-20)
