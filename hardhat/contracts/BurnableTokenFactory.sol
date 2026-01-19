// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import "./BurnableToken.sol";

/**
 * @title BurnableTokenFactory
 * @dev Factory contract for deploying BurnableToken contracts with deterministic addresses using CREATE2
 */
contract BurnableTokenFactory {
    event TokenCreated(address indexed tokenAddress, string name, string symbol, address indexed deployer);

    /**
     * @dev Deploys a new BurnableToken using CREATE2
     * @param name Token name
     * @param symbol Token symbol
     * @param salt Salt for CREATE2 deployment (derived from deployer + name + symbol)
     * @return token Address of the deployed token
     */
    function deployToken(
        string memory name,
        string memory symbol,
        bytes32 salt
    ) external returns (address token) {
        // Deploy using CREATE2
        BurnableToken newToken = new BurnableToken{salt: salt}(name, symbol);
        token = address(newToken);

        // Transfer roles from factory to the actual deployer (msg.sender)
        bytes32 MINTER_ROLE = keccak256("MINTER_ROLE");
        bytes32 DEFAULT_ADMIN_ROLE = 0x00; // DEFAULT_ADMIN_ROLE is 0x00...

        // Grant roles to the actual deployer
        newToken.grantRole(MINTER_ROLE, msg.sender);
        newToken.grantRole(DEFAULT_ADMIN_ROLE, msg.sender);

        // Renounce roles from factory
        newToken.renounceRole(MINTER_ROLE, address(this));
        newToken.renounceRole(DEFAULT_ADMIN_ROLE, address(this));

        emit TokenCreated(token, name, symbol, msg.sender);
    }

    /**
     * @dev Predicts the address of a token before deployment
     * @param deployer Address of the deployer (msg.sender when deployToken is called)
     * @param name Token name
     * @param symbol Token symbol
     * @param salt Salt for CREATE2
     * @return predicted The predicted address
     */
    function predictTokenAddress(
        address deployer,
        string memory name,
        string memory symbol,
        bytes32 salt
    ) external view returns (address predicted) {
        bytes memory bytecode = abi.encodePacked(
            type(BurnableToken).creationCode,
            abi.encode(name, symbol)
        );
        bytes32 hash = keccak256(
            abi.encodePacked(
                bytes1(0xff),
                address(this),
                salt,
                keccak256(bytecode)
            )
        );
        predicted = address(uint160(uint256(hash)));
    }

    /**
     * @dev Calculates the salt for CREATE2 deployment
     * @param deployer Address of the deployer
     * @param name Token name
     * @param symbol Token symbol
     * @return salt The calculated salt
     */
    function calculateSalt(
        address deployer,
        string memory name,
        string memory symbol
    ) external pure returns (bytes32 salt) {
        salt = keccak256(abi.encodePacked(deployer, name, symbol));
    }
}
