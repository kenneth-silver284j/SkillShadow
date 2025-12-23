pragma solidity ^0.8.24;

import { FHE, euint32, externalEuint32 } from "@fhevm/solidity/lib/FHE.sol";
import { ZamaEthereumConfig } from "@fhevm/solidity/config/ZamaConfig.sol";

contract SkillShadow is ZamaEthereumConfig {
    
    struct TalentData {
        string talentId;                
        euint32 encryptedSkill;         
        uint256 experience;             
        uint256 salaryExpectation;      
        string description;             
        address creator;                
        uint256 timestamp;              
        uint32 decryptedSkill;          
        bool isVerified;                
    }
    
    mapping(string => TalentData) public talentData;
    
    string[] public talentIds;
    
    event TalentDataCreated(string indexed talentId, address indexed creator);
    event DecryptionVerified(string indexed talentId, uint32 decryptedSkill);
    
    constructor() ZamaEthereumConfig() {
    }
    
    function createTalentData(
        string calldata talentId,
        string calldata name,
        externalEuint32 encryptedSkill,
        bytes calldata inputProof,
        uint256 experience,
        uint256 salaryExpectation,
        string calldata description
    ) external {
        require(bytes(talentData[talentId].talentId).length == 0, "Talent data already exists");
        
        require(FHE.isInitialized(FHE.fromExternal(encryptedSkill, inputProof)), "Invalid encrypted input");
        
        talentData[talentId] = TalentData({
            talentId: talentId,
            encryptedSkill: FHE.fromExternal(encryptedSkill, inputProof),
            experience: experience,
            salaryExpectation: salaryExpectation,
            description: description,
            creator: msg.sender,
            timestamp: block.timestamp,
            decryptedSkill: 0,
            isVerified: false
        });
        
        FHE.allowThis(talentData[talentId].encryptedSkill);
        
        FHE.makePubliclyDecryptable(talentData[talentId].encryptedSkill);
        
        talentIds.push(talentId);
        
        emit TalentDataCreated(talentId, msg.sender);
    }
    
    function verifyDecryption(
        string calldata talentId, 
        bytes memory abiEncodedClearValue,
        bytes memory decryptionProof
    ) external {
        require(bytes(talentData[talentId].talentId).length > 0, "Talent data does not exist");
        require(!talentData[talentId].isVerified, "Data already verified");
        
        bytes32[] memory cts = new bytes32[](1);
        cts[0] = FHE.toBytes32(talentData[talentId].encryptedSkill);
        
        FHE.checkSignatures(cts, abiEncodedClearValue, decryptionProof);
        
        uint32 decodedValue = abi.decode(abiEncodedClearValue, (uint32));
        
        talentData[talentId].decryptedSkill = decodedValue;
        talentData[talentId].isVerified = true;
        
        emit DecryptionVerified(talentId, decodedValue);
    }
    
    function getEncryptedSkill(string calldata talentId) external view returns (euint32) {
        require(bytes(talentData[talentId].talentId).length > 0, "Talent data does not exist");
        return talentData[talentId].encryptedSkill;
    }
    
    function getTalentData(string calldata talentId) external view returns (
        string memory name,
        uint256 experience,
        uint256 salaryExpectation,
        string memory description,
        address creator,
        uint256 timestamp,
        bool isVerified,
        uint32 decryptedSkill
    ) {
        require(bytes(talentData[talentId].talentId).length > 0, "Talent data does not exist");
        TalentData storage data = talentData[talentId];
        
        return (
            data.talentId,
            data.experience,
            data.salaryExpectation,
            data.description,
            data.creator,
            data.timestamp,
            data.isVerified,
            data.decryptedSkill
        );
    }
    
    function getAllTalentIds() external view returns (string[] memory) {
        return talentIds;
    }
    
    function isAvailable() public pure returns (bool) {
        return true;
    }
}