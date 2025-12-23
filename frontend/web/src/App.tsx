import { ConnectButton } from '@rainbow-me/rainbowkit';
import '@rainbow-me/rainbowkit/styles.css';
import React, { useEffect, useState } from "react";
import { getContractReadOnly, getContractWithSigner } from "./components/useContract";
import "./App.css";
import { useAccount } from 'wagmi';
import { useFhevm, useEncrypt, useDecrypt } from '../fhevm-sdk/src';

interface TalentData {
  id: number;
  name: string;
  businessId: string;
  encryptedValueHandle?: string;
  publicValue1: number;
  publicValue2: number;
  description: string;
  creator: string;
  timestamp: number;
  isVerified?: boolean;
  decryptedValue?: number;
}

const App: React.FC = () => {
  const { address, isConnected } = useAccount();
  const [loading, setLoading] = useState(true);
  const [talents, setTalents] = useState<TalentData[]>([]);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [creatingTalent, setCreatingTalent] = useState(false);
  const [transactionStatus, setTransactionStatus] = useState<{ visible: boolean; status: "pending" | "success" | "error"; message: string; }>({ 
    visible: false, 
    status: "pending", 
    message: "" 
  });
  const [newTalentData, setNewTalentData] = useState({ name: "", skillValue: "", description: "" });
  const [selectedTalent, setSelectedTalent] = useState<TalentData | null>(null);
  const [isDecrypting, setIsDecrypting] = useState(false);
  const [contractAddress, setContractAddress] = useState("");
  const [fhevmInitializing, setFhevmInitializing] = useState(false);
  const [showConnectPrompt, setShowConnectPrompt] = useState(false);
  const [searchTerm, setSearchTerm] = useState("");
  const [filterVerified, setFilterVerified] = useState(false);
  const [userHistory, setUserHistory] = useState<string[]>([]);
  const [stats, setStats] = useState({ total: 0, verified: 0, avgSkill: 0 });
  const [currentPage, setCurrentPage] = useState(1);
  const itemsPerPage = 5;

  const { status, initialize, isInitialized } = useFhevm();
  const { encrypt, isEncrypting } = useEncrypt();
  const { verifyDecryption, isDecrypting: fheIsDecrypting } = useDecrypt();

  useEffect(() => {
    const initFhevmAfterConnection = async () => {
      if (!isConnected) return;
      if (isInitialized || fhevmInitializing) return;
      try {
        setFhevmInitializing(true);
        await initialize();
      } catch (error) {
        console.error('FHEVM init failed:', error);
        setTransactionStatus({ 
          visible: true, 
          status: "error", 
          message: "FHEVM initialization failed" 
        });
        setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      } finally {
        setFhevmInitializing(false);
      }
    };
    initFhevmAfterConnection();
  }, [isConnected, isInitialized, initialize, fhevmInitializing]);

  useEffect(() => {
    const loadDataAndContract = async () => {
      try {
        await loadData();
        if (isConnected) {
          const contract = await getContractReadOnly();
          if (contract) setContractAddress(await contract.getAddress());
        }
      } catch (error) {
        console.error('Failed to load data:', error);
      } finally {
        setLoading(false);
      }
    };
    loadDataAndContract();
  }, [isConnected]);

  const loadData = async () => {
    setIsRefreshing(true);
    try {
      const contract = await getContractReadOnly();
      if (!contract) {
        console.warn('No contract available');
        setTalents([]);
        return;
      }
      const businessIds = await contract.getAllBusinessIds();
      const talentsList: TalentData[] = [];
      for (const businessId of businessIds) {
        try {
          const businessData = await contract.getBusinessData(businessId);
          talentsList.push({
            id: parseInt(businessId.replace('talent-', '')) || Date.now(),
            name: businessData.name,
            businessId: businessId,
            publicValue1: Number(businessData.publicValue1) || 0,
            publicValue2: Number(businessData.publicValue2) || 0,
            description: businessData.description,
            creator: businessData.creator,
            timestamp: Number(businessData.timestamp),
            isVerified: businessData.isVerified,
            decryptedValue: Number(businessData.decryptedValue) || 0
          });
        } catch (e) {
          console.error('Error loading business data:', e);
        }
      }
      setTalents(talentsList);
      updateStats(talentsList);
    } catch (e) {
      console.error('Failed to load data:', e);
      setTransactionStatus({ 
        visible: true, 
        status: "error", 
        message: "Failed to load data" 
      });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      setTalents([]);
    } finally { 
      setIsRefreshing(false); 
    }
  };

  const updateStats = (data: TalentData[]) => {
    const total = data.length;
    const verified = data.filter(t => t.isVerified).length;
    const avgSkill = data.length > 0 
      ? data.reduce((sum, t) => sum + t.publicValue1, 0) / data.length 
      : 0;
    setStats({ total, verified, avgSkill });
  };

  const handleCreateClick = () => {
    if (!isConnected) {
      setShowConnectPrompt(true);
      setTransactionStatus({ 
        visible: true, 
        status: "error", 
        message: "Please connect wallet" 
      });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      return;
    }
    if (!isInitialized || fhevmInitializing) {
      setTransactionStatus({ 
        visible: true, 
        status: "error", 
        message: "FHEVM initializing" 
      });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      return;
    }
    setShowCreateModal(true);
  };

  const createTalent = async () => {
    if (!isConnected || !address) { 
      setTransactionStatus({ visible: true, status: "error", message: "Connect wallet first" });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      return; 
    }
    if (!isInitialized) {
      setTransactionStatus({ 
        visible: true, 
        status: "error", 
        message: "FHEVM not initialized" 
      });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      return;
    }
    setCreatingTalent(true);
    setTransactionStatus({ visible: true, status: "pending", message: "Creating talent with FHE" });
    try {
      const contract = await getContractWithSigner();
      if (!contract) throw new Error("No contract");
      const skillValue = parseInt(newTalentData.skillValue) || 0;
      const businessId = `talent-${Date.now()}`;
      const encryptedResult = await encrypt(contractAddress, address, skillValue);
      const tx = await contract.createBusinessData(
        businessId,
        newTalentData.name,
        encryptedResult.encryptedData,
        encryptedResult.proof,
        skillValue,
        0,
        newTalentData.description
      );
      setTransactionStatus({ visible: true, status: "pending", message: "Waiting transaction" });
      await tx.wait();
      setUserHistory(prev => [...prev, `Created talent: ${newTalentData.name}`]);
      setTransactionStatus({ visible: true, status: "success", message: "Talent created" });
      setTimeout(() => {
        setTransactionStatus({ visible: false, status: "pending", message: "" });
      }, 2000);
      await loadData();
      setShowCreateModal(false);
      setNewTalentData({ name: "", skillValue: "", description: "" });
    } catch (e: any) {
      const errorMessage = e.message?.includes("user rejected transaction") 
        ? "Transaction rejected" 
        : "Submission failed: " + (e.message || "Unknown");
      setTransactionStatus({ visible: true, status: "error", message: errorMessage });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
    } finally { 
      setCreatingTalent(false); 
    }
  };

  const handleDecryptClick = async (businessId: string) => {
    if (!isConnected) {
      setShowConnectPrompt(true);
      setTransactionStatus({ 
        visible: true, 
        status: "error", 
        message: "Connect wallet to decrypt" 
      });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      return null;
    }
    if (!isInitialized) {
      setTransactionStatus({ 
        visible: true, 
        status: "error", 
        message: "FHEVM not initialized" 
      });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      return null;
    }
    return await decryptData(businessId);
  };

  const decryptData = async (businessId: string): Promise<number | null> => {
    if (!isConnected || !address) { 
      setTransactionStatus({ visible: true, status: "error", message: "Connect wallet" });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      return null; 
    }
    setIsDecrypting(true);
    try {
      const contractRead = await getContractReadOnly();
      if (!contractRead) return null;
      const businessData = await contractRead.getBusinessData(businessId);
      if (businessData.isVerified) {
        const storedValue = Number(businessData.decryptedValue) || 0;
        setTransactionStatus({ 
          visible: true, 
          status: "success", 
          message: "Data verified" 
        });
        setTimeout(() => {
          setTransactionStatus({ visible: false, status: "pending", message: "" });
        }, 2000);
        return storedValue;
      }
      const contractWrite = await getContractWithSigner();
      if (!contractWrite) return null;
      const encryptedValueHandle = await contractRead.getEncryptedValue(businessId);
      const result = await verifyDecryption(
        [encryptedValueHandle],
        contractAddress,
        (abiEncodedClearValues: string, decryptionProof: string) => 
          contractWrite.verifyDecryption(businessId, abiEncodedClearValues, decryptionProof)
      );
      setTransactionStatus({ visible: true, status: "pending", message: "Verifying decryption" });
      const clearValue = result.decryptionResult.clearValues[encryptedValueHandle];
      await loadData();
      setUserHistory(prev => [...prev, `Decrypted talent ID: ${businessId}`]);
      setTransactionStatus({ visible: true, status: "success", message: "Decrypted and verified" });
      setTimeout(() => {
        setTransactionStatus({ visible: false, status: "pending", message: "" });
      }, 2000);
      return Number(clearValue);
    } catch (e: any) { 
      if (e.message?.includes("Data already verified")) {
        setTransactionStatus({ 
          visible: true, 
          status: "success", 
          message: "Data verified" 
        });
        setTimeout(() => {
          setTransactionStatus({ visible: false, status: "pending", message: "" });
        }, 2000);
        await loadData();
        return null;
      }
      setTransactionStatus({ 
        visible: true, 
        status: "error", 
        message: "Decryption failed: " + (e.message || "Unknown") 
      });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      return null; 
    } finally { 
      setIsDecrypting(false); 
    }
  };

  const handleCheckAvailability = async () => {
    try {
      const contract = await getContractReadOnly();
      if (!contract) throw new Error("No contract");
      const isAvailable = await contract.isAvailable();
      if (isAvailable) {
        setTransactionStatus({ 
          visible: true, 
          status: "success", 
          message: "Contract is available" 
        });
        setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 2000);
      }
    } catch (error) {
      console.error('Check availability failed:', error);
    }
  };

  const filteredTalents = talents.filter(talent => {
    const matchesSearch = talent.name.toLowerCase().includes(searchTerm.toLowerCase()) || 
                        talent.description.toLowerCase().includes(searchTerm.toLowerCase());
    const matchesFilter = !filterVerified || talent.isVerified;
    return matchesSearch && matchesFilter;
  });

  const paginatedTalents = filteredTalents.slice(
    (currentPage - 1) * itemsPerPage,
    currentPage * itemsPerPage
  );

  const totalPages = Math.ceil(filteredTalents.length / itemsPerPage);

  if (loading) return (
    <div className="loading-screen">
      <div className="fhe-spinner"></div>
      <p>Loading Shadow Talent Search...</p>
    </div>
  );

  return (
    <div className="app-container">
      <div className="left-panel">
        <div className="panel-header">
          <h1>Shadow Talent</h1>
          <div className="subtitle">FHE Encrypted Talent Matching</div>
        </div>
        
        <div className="search-section">
          <div className="search-input-container">
            <input
              type="text"
              placeholder="Search talents..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="search-input"
            />
            <div className="search-icon">🔍</div>
          </div>
          <div className="filter-options">
            <label className="filter-checkbox">
              <input
                type="checkbox"
                checked={filterVerified}
                onChange={(e) => setFilterVerified(e.target.checked)}
              />
              <span>Show verified only</span>
            </label>
          </div>
        </div>

        <div className="stats-panel metal-panel">
          <h3>Talent Dashboard</h3>
          <div className="stats-grid">
            <div className="stat-item">
              <div className="stat-label">Total Talents</div>
              <div className="stat-value">{stats.total}</div>
            </div>
            <div className="stat-item">
              <div className="stat-label">Verified</div>
              <div className="stat-value">{stats.verified}</div>
            </div>
            <div className="stat-item">
              <div className="stat-label">Avg Skill</div>
              <div className="stat-value">{stats.avgSkill.toFixed(1)}</div>
            </div>
          </div>
        </div>

        <div className="history-panel metal-panel">
          <h3>Recent Activity</h3>
          <div className="history-list">
            {userHistory.length === 0 ? (
              <div className="empty-history">No activity yet</div>
            ) : (
              userHistory.slice(-5).map((item, index) => (
                <div key={index} className="history-item">
                  <div className="history-icon">📝</div>
                  <div className="history-text">{item}</div>
                </div>
              ))
            )}
          </div>
        </div>

        <div className="faq-panel metal-panel">
          <h3>FAQ</h3>
          <div className="faq-item">
            <div className="faq-question">How does FHE protect talent data?</div>
            <div className="faq-answer">Skills are encrypted with FHE. Only matched employers can decrypt with consent.</div>
          </div>
          <div className="faq-item">
            <div className="faq-question">What data is public?</div>
            <div className="faq-answer">Only metadata like timestamps and public tags. Skills remain encrypted.</div>
          </div>
          <div className="faq-item">
            <div className="faq-question">How to verify a talent?</div>
            <div className="faq-answer">Click "Verify Decryption" to perform FHE verification on-chain.</div>
          </div>
        </div>
      </div>

      <div className="right-panel">
        <header className="app-header">
          <div className="header-actions">
            <button 
              onClick={handleCheckAvailability} 
              className="check-availability-btn"
            >
              Check Contract
            </button>
            <button 
              onClick={handleCreateClick} 
              className={`create-btn ${!isConnected || !isInitialized ? 'disabled' : ''}`}
              title={!isConnected ? "Connect wallet" : !isInitialized ? "FHEVM initializing" : ""}
            >
              + Add Talent
            </button>
            <div className="wallet-connect-wrapper">
              <ConnectButton accountStatus="address" chainStatus="icon" showBalance={false}/>
            </div>
          </div>
        </header>
        
        {!isConnected && (
          <div className="connection-banner">
            <div className="banner-content">
              <span className="banner-icon">🔐</span>
              <div className="banner-text">
                <strong>Connect Wallet</strong> to initialize FHE SDK
              </div>
            </div>
          </div>
        )}

        <div className="talents-section">
          <div className="section-header">
            <h2>Encrypted Talent Pool</h2>
            <div className="header-actions">
              <button 
                onClick={loadData} 
                className="refresh-btn" 
                disabled={isRefreshing}
              >
                {isRefreshing ? "Refreshing..." : "Refresh"}
              </button>
            </div>
          </div>
          
          <div className="talents-list">
            {paginatedTalents.length === 0 ? (
              <div className="no-talents">
                <p>No encrypted talents found</p>
                <button 
                  className={`create-btn ${!isConnected || !isInitialized ? 'disabled' : ''}`}
                  onClick={handleCreateClick}
                  title={!isConnected ? "Connect wallet" : !isInitialized ? "FHEVM initializing" : ""}
                >
                  {!isConnected ? "Connect Wallet" : "Add First Talent"}
                </button>
              </div>
            ) : paginatedTalents.map((talent, index) => (
              <div 
                className={`talent-item ${selectedTalent?.id === talent.id ? "selected" : ""} ${talent.isVerified ? "verified" : ""}`} 
                key={index}
                onClick={() => setSelectedTalent(talent)}
              >
                <div className="talent-header">
                  <div className="talent-name">{talent.name}</div>
                  <div className={`talent-status ${talent.isVerified ? 'verified' : 'encrypted'}`}>
                    {talent.isVerified ? '✅ Verified' : '🔐 Encrypted'}
                  </div>
                </div>
                <div className="talent-description">{talent.description}</div>
                <div className="talent-footer">
                  <div className="talent-meta">
                    <span>Skill: {talent.publicValue1}/10</span>
                    <span>Added: {new Date(talent.timestamp * 1000).toLocaleDateString()}</span>
                  </div>
                  <div className="talent-creator">By: {talent.creator.substring(0, 6)}...{talent.creator.substring(38)}</div>
                </div>
              </div>
            ))}
          </div>

          {totalPages > 1 && (
            <div className="pagination">
              <button 
                onClick={() => setCurrentPage(prev => Math.max(1, prev - 1))}
                disabled={currentPage === 1}
                className="page-btn"
              >
                Previous
              </button>
              <span className="page-info">Page {currentPage} of {totalPages}</span>
              <button 
                onClick={() => setCurrentPage(prev => Math.min(totalPages, prev + 1))}
                disabled={currentPage === totalPages}
                className="page-btn"
              >
                Next
              </button>
            </div>
          )}
        </div>
      </div>
      
      {showCreateModal && (
        <ModalCreateTalent 
          onSubmit={createTalent} 
          onClose={() => setShowCreateModal(false)} 
          creating={creatingTalent} 
          talentData={newTalentData} 
          setTalentData={setNewTalentData}
          isEncrypting={isEncrypting}
        />
      )}
      
      {selectedTalent && (
        <TalentDetailModal 
          talent={selectedTalent} 
          onClose={() => { 
            setSelectedTalent(null);
          }} 
          isDecrypting={isDecrypting || fheIsDecrypting} 
          decryptData={() => handleDecryptClick(selectedTalent.businessId)}
          isConnected={isConnected}
          isFhevmInitialized={isInitialized && !fhevmInitializing}
        />
      )}
      
      {transactionStatus.visible && (
        <div className="transaction-modal">
          <div className="transaction-content">
            <div className={`transaction-icon ${transactionStatus.status}`}>
              {transactionStatus.status === "pending" && <div className="fhe-spinner"></div>}
              {transactionStatus.status === "success" && <div className="success-icon">✓</div>}
              {transactionStatus.status === "error" && <div className="error-icon">✗</div>}
            </div>
            <div className="transaction-message">{transactionStatus.message}</div>
          </div>
        </div>
      )}

      {showConnectPrompt && (
        <div className="modal-overlay">
          <div className="connect-prompt-modal">
            <div className="modal-header">
              <h2>Connect Wallet Required</h2>
              <button onClick={() => setShowConnectPrompt(false)} className="close-modal">&times;</button>
            </div>
            <div className="modal-body">
              <div className="connect-icon">🔐</div>
              <h3>Wallet Required</h3>
              <p>Connect wallet to enable FHE operations</p>
              <div className="wallet-connect-center">
                <ConnectButton accountStatus="address" chainStatus="icon" showBalance={false}/>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

const ModalCreateTalent: React.FC<{
  onSubmit: () => void; 
  onClose: () => void; 
  creating: boolean;
  talentData: any;
  setTalentData: (data: any) => void;
  isEncrypting: boolean;
}> = ({ onSubmit, onClose, creating, talentData, setTalentData, isEncrypting }) => {
  const handleChange = (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => {
    const { name, value } = e.target;
    if (name === 'skillValue') {
      const intValue = value.replace(/[^\d]/g, '');
      setTalentData({ ...talentData, [name]: intValue });
    } else {
      setTalentData({ ...talentData, [name]: value });
    }
  };

  return (
    <div className="modal-overlay">
      <div className="create-talent-modal">
        <div className="modal-header">
          <h2>Add Encrypted Talent</h2>
          <button onClick={onClose} className="close-modal">&times;</button>
        </div>
        <div className="modal-body">
          <div className="fhe-notice">
            <strong>FHE Encryption</strong>
            <p>Skill value encrypted with Zama FHE (Integer only)</p>
          </div>
          <div className="form-group">
            <label>Talent Name *</label>
            <input 
              type="text" 
              name="name" 
              value={talentData.name} 
              onChange={handleChange} 
              placeholder="Enter talent name" 
            />
          </div>
          <div className="form-group">
            <label>Skill Value (Integer) *</label>
            <input 
              type="number" 
              name="skillValue" 
              value={talentData.skillValue} 
              onChange={handleChange} 
              placeholder="Enter skill value" 
              step="1"
              min="0"
            />
            <div className="data-type-label">FHE Encrypted Integer</div>
          </div>
          <div className="form-group">
            <label>Description *</label>
            <textarea 
              name="description" 
              value={talentData.description} 
              onChange={handleChange} 
              placeholder="Enter talent description" 
              rows={3}
            />
          </div>
        </div>
        <div className="modal-footer">
          <button onClick={onClose} className="cancel-btn">Cancel</button>
          <button 
            onClick={onSubmit} 
            disabled={creating || isEncrypting || !talentData.name || !talentData.skillValue || !talentData.description} 
            className="submit-btn"
          >
            {creating || isEncrypting ? "Encrypting..." : "Create Talent"}
          </button>
        </div>
      </div>
    </div>
  );
};

const TalentDetailModal: React.FC<{
  talent: TalentData;
  onClose: () => void;
  isDecrypting: boolean;
  decryptData: () => Promise<number | null>;
  isConnected: boolean;
  isFhevmInitialized: boolean;
}> = ({ talent, onClose, isDecrypting, decryptData, isConnected, isFhevmInitialized }) => {
  const handleDecrypt = async () => {
    if (!isConnected || !isFhevmInitialized) return;
    await decryptData();
  };

  return (
    <div className="modal-overlay">
      <div className="talent-detail-modal">
        <div className="modal-header">
          <h2>Talent Details</h2>
          <button onClick={onClose} className="close-modal">&times;</button>
        </div>
        <div className="modal-body">
          <div className="talent-info">
            <div className="info-item">
              <span>Name:</span>
              <strong>{talent.name}</strong>
            </div>
            <div className="info-item">
              <span>Creator:</span>
              <strong>{talent.creator.substring(0, 6)}...{talent.creator.substring(38)}</strong>
            </div>
            <div className="info-item">
              <span>Date Added:</span>
              <strong>{new Date(talent.timestamp * 1000).toLocaleDateString()}</strong>
            </div>
            <div className="info-item">
              <span>Public Skill Score:</span>
              <strong>{talent.publicValue1}/10</strong>
            </div>
          </div>
          <div className="data-section">
            <h3>Encrypted Skill Data</h3>
            <div className="data-row">
              <div className="data-label">Skill Value:</div>
              <div className="data-value">
                {talent.isVerified && talent.decryptedValue ? 
                  `${talent.decryptedValue} (Verified)` : 
                  "🔒 FHE Encrypted"
                }
              </div>
              {!isConnected ? (
                <button 
                  className="decrypt-btn disabled"
                  title="Connect wallet to decrypt"
                >
                  🔐 Connect to Decrypt
                </button>
              ) : !isFhevmInitialized ? (
                <button 
                  className="decrypt-btn disabled"
                  title="FHEVM initializing"
                >
                  ⏳ Initializing
                </button>
              ) : (
                <button 
                  className={`decrypt-btn ${talent.isVerified ? 'decrypted' : ''}`}
                  onClick={handleDecrypt} 
                  disabled={isDecrypting || talent.isVerified}
                >
                  {isDecrypting ? (
                    "🔓 Verifying..."
                  ) : talent.isVerified ? (
                    "✅ Verified"
                  ) : (
                    "🔓 Verify Decryption"
                  )}
                </button>
              )}
            </div>
            <div className="fhe-info">
              <div className="fhe-icon">🔐</div>
              <div>
                <strong>FHE Decryption Process</strong>
                <p>Click to perform offline decryption and on-chain verification with FHE.checkSignatures.</p>
              </div>
            </div>
          </div>
          <div className="description-section">
            <h3>Description</h3>
            <div className="description-content">{talent.description}</div>
          </div>
        </div>
        <div className="modal-footer">
          <button onClick={onClose} className="close-btn">Close</button>
          {!talent.isVerified && isConnected && isFhevmInitialized && (
            <button 
              onClick={handleDecrypt} 
              disabled={isDecrypting}
              className="verify-btn"
            >
              {isDecrypting ? "Verifying..." : "Verify on-chain"}
            </button>
          )}
        </div>
      </div>
    </div>
  );
};

export default App;