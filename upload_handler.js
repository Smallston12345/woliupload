require('dotenv').config();
const express = require('express');
const cors = require('cors');
const axios = require('axios');
const app = express();

// 中間件
app.use(cors());
app.use(express.json());

// 從環境變數載入 Ragic API 設定
const RAGIC_CONFIG = {
  baseUrl: process.env.RAGIC_BASE_URL || 'https://ap13.ragic.com',
  accountId: process.env.RAGIC_ACCOUNT_ID,
  databaseId: process.env.RAGIC_DATABASE_ID,
  sheetId: process.env.RAGIC_SHEET_ID,
  apiKey: process.env.RAGIC_API_KEY
};

// 驗證必要的環境變數
function validateEnvironment() {
  const required = ['RAGIC_ACCOUNT_ID', 'RAGIC_DATABASE_ID', 'RAGIC_SHEET_ID', 'RAGIC_API_KEY'];
  const missing = required.filter(key => !process.env[key]);
  
  if (missing.length > 0) {
    console.error('❌ 缺少必要的環境變數:');
    missing.forEach(key => console.error(`   - ${key}`));
    console.error('\n請檢查 .env 檔案或環境變數設定');
    process.exit(1);
  }
  
  console.log('✅ 環境變數驗證通過');
  console.log(`📋 Ragic 配置: ${RAGIC_CONFIG.baseUrl}/${RAGIC_CONFIG.accountId}/${RAGIC_CONFIG.databaseId}/${RAGIC_CONFIG.sheetId}`);
}

// 上傳資料到 Ragic 的 API 端點
app.post('/api/upload', async (req, res) => {
  try {
    console.log('收到上傳請求:', req.body);
    
    const { name, id, birthday, gender, leftGrip, rightGrip } = req.body;
    
    // 驗證必要欄位
    if (!name || !id || !birthday || !gender) {
      return res.status(400).json({
        success: false,
        message: '缺少必要欄位：姓名、身分證、生日、性別'
      });
    }
    
    // 檢查握力資料
    if (!leftGrip && !rightGrip) {
      return res.status(400).json({
        success: false,
        message: '至少需要一項握力資料'
      });
    }
    
    // 構建要上傳到 Ragic 的資料
    const ragicData = {
      '1000019': name,        // 姓名欄位
      '1000020': id,          // 身分證欄位
      '1000021': birthday,    // 生日欄位
      '1000022': gender,      // 性別欄位
    };

    // 只有握力大於 0 才加入數據
    if (leftGrip && parseFloat(leftGrip) > 0) {
      ragicData['1000023'] = parseFloat(leftGrip);   // 左手握力欄位
    }
    if (rightGrip && parseFloat(rightGrip) > 0) {
      ragicData['1000024'] = parseFloat(rightGrip);  // 右手握力欄位
    }
    
    console.log('準備上傳到 Ragic 的資料:', ragicData);
    
    // 構建 Ragic API URL
    const ragicUrl = `${RAGIC_CONFIG.baseUrl}/${RAGIC_CONFIG.accountId}/${RAGIC_CONFIG.databaseId}/${RAGIC_CONFIG.sheetId}`;
    console.log('Ragic API URL:', ragicUrl);
    
    // Ragic API 認證
    const authHeader = `Basic ${RAGIC_CONFIG.apiKey}`;
    console.log('認證標頭:', authHeader.substring(0, 20) + '...');
    
    // 發送請求到 Ragic
    const response = await axios.post(ragicUrl, ragicData, {
      headers: {
        'Authorization': authHeader,
        'Content-Type': 'application/json'
      },
      timeout: parseInt(process.env.API_TIMEOUT) || 30000 // 可配置的超時時間
    });
    
    console.log('Ragic API 回應狀態:', response.status);
    console.log('Ragic API 回應數據:', response.data);
    
    // 成功回應
    res.json({
      success: true,
      message: '資料已成功上傳到 Ragic',
      data: {
        id: response.data?.id || 'created',
        timestamp: new Date().toISOString(),
        ragicResponse: response.data,
        uploadedData: {
          name,
          id,
          birthday,
          gender,
          leftGrip: leftGrip ? parseFloat(leftGrip) : null,
          rightGrip: rightGrip ? parseFloat(rightGrip) : null
        }
      }
    });
    
  } catch (error) {
    console.error('上傳失敗:', error);
    
    let errorMessage = '上傳失敗';
    let statusCode = 500;
    let errorDetails = {};
    
    if (error.response) {
      // Ragic API 回應錯誤
      console.error('Ragic API 錯誤狀態:', error.response.status);
      console.error('Ragic API 錯誤數據:', error.response.data);
      
      errorMessage = `Ragic API 錯誤 (${error.response.status}): ${error.response.data?.error || error.response.statusText || '未知錯誤'}`;
      statusCode = error.response.status;
      
      if (process.env.NODE_ENV === 'development') {
        errorDetails = {
          ragicStatus: error.response.status,
          ragicData: error.response.data,
          ragicHeaders: error.response.headers
        };
      }
      
    } else if (error.request) {
      // 網路連線錯誤
      console.error('網路請求錯誤:', error.code);
      errorMessage = '無法連接到 Ragic 伺服器，請檢查網路連線';
      statusCode = 503;
      
      if (process.env.NODE_ENV === 'development') {
        errorDetails = {
          requestError: '網路連線失敗',
          timeout: error.code === 'ECONNABORTED' ? true : false,
          errorCode: error.code
        };
      }
      
    } else {
      // 其他錯誤
      console.error('其他錯誤:', error.message);
      errorMessage = error.message || '未知錯誤';
      
      if (process.env.NODE_ENV === 'development') {
        errorDetails = {
          errorType: 'general',
          originalError: error.message
        };
      }
    }
    
    res.status(statusCode).json({
      success: false,
      message: errorMessage,
      error: process.env.NODE_ENV === 'development' ? errorDetails : undefined,
      timestamp: new Date().toISOString()
    });
  }
});

// 測試 Ragic API 連接的端點
app.get('/api/test-ragic', async (req, res) => {
  try {
    const ragicUrl = `${RAGIC_CONFIG.baseUrl}/${RAGIC_CONFIG.accountId}/${RAGIC_CONFIG.databaseId}/${RAGIC_CONFIG.sheetId}`;
    const authHeader = `Basic ${RAGIC_CONFIG.apiKey}`;
    
    console.log('測試 Ragic API 連接...');
    console.log('URL:', ragicUrl);
    
    // 發送 GET 請求測試連接
    const response = await axios.get(ragicUrl, {
      headers: {
        'Authorization': authHeader
      },
      timeout: parseInt(process.env.API_TIMEOUT) || 10000,
      params: {
        limit: 1  // 只獲取一筆資料來測試
      }
    });
    
    res.json({
      success: true,
      message: 'Ragic API 連接測試成功',
      status: response.status,
      dataCount: Array.isArray(response.data) ? response.data.length : 'N/A',
      timestamp: new Date().toISOString()
    });
    
  } catch (error) {
    console.error('Ragic API 連接測試失敗:', error);
    
    let errorInfo = {
      success: false,
      message: 'Ragic API 連接測試失敗',
      timestamp: new Date().toISOString()
    };
    
    if (error.response) {
      errorInfo.status = error.response.status;
      errorInfo.error = error.response.data;
    } else if (error.request) {
      errorInfo.error = '網路連線失敗';
    } else {
      errorInfo.error = error.message;
    }
    
    res.status(500).json(errorInfo);
  }
});

// 健康檢查端點
app.get('/api/health', (req, res) => {
  res.json({
    status: 'ok',
    timestamp: new Date().toISOString(),
    message: 'Node.js 後端服務運行正常',
    environment: process.env.NODE_ENV || 'development',
    ragicConfig: {
      baseUrl: RAGIC_CONFIG.baseUrl,
      accountId: RAGIC_CONFIG.accountId ? '***' + RAGIC_CONFIG.accountId.slice(-3) : 'not set',
      databaseId: RAGIC_CONFIG.databaseId || 'not set',
      sheetId: RAGIC_CONFIG.sheetId || 'not set',
      hasApiKey: !!RAGIC_CONFIG.apiKey
    }
  });
});

// 獲取環境變數配置的端點
app.get('/api/env-info', (req, res) => {
  if (process.env.NODE_ENV === 'production') {
    return res.status(403).json({
      success: false,
      message: '生產環境不允許訪問環境變數資訊'
    });
  }
  
  res.json({
    success: true,
    environment: process.env.NODE_ENV,
    port: process.env.PORT,
    ragicConfig: {
      baseUrl: RAGIC_CONFIG.baseUrl,
      accountId: RAGIC_CONFIG.accountId,
      databaseId: RAGIC_CONFIG.databaseId,
      sheetId: RAGIC_CONFIG.sheetId,
      hasApiKey: !!RAGIC_CONFIG.apiKey,
      apiKeyLength: RAGIC_CONFIG.apiKey ? RAGIC_CONFIG.apiKey.length : 0
    },
    apiTimeout: process.env.API_TIMEOUT || 30000
  });
});

// 錯誤處理中間件
app.use((err, req, res, next) => {
  console.error('伺服器錯誤:', err);
  res.status(500).json({
    success: false,
    message: '伺服器內部錯誤',
    error: process.env.NODE_ENV === 'development' ? err.message : undefined,
    timestamp: new Date().toISOString()
  });
});

validateEnvironment();

const PORT = process.env.PORT || 3000;

app.listen(PORT, () => {
  console.log(`Node.js 後端伺服器運行在端口 ${PORT}`);
  console.log(`環境: ${process.env.NODE_ENV || 'development'}`);
  console.log(`API 端點: http://localhost:${PORT}/api/upload`);
  console.log(`健康檢查: http://localhost:${PORT}/api/health`);
  console.log(`Ragic 測試: http://localhost:${PORT}/api/test-ragic`);
  
  if (process.env.NODE_ENV !== 'production') {
    console.log(`環境變數資訊: http://localhost:${PORT}/api/env-info`);
  }
});

module.exports = app;