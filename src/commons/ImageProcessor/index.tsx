import React, { useState, useCallback } from 'react';
import {
  Box,
  Paper,
  Typography,
  Button,
  Grid,
  Card,
  CardContent,
  CardActions,
  Slider,
  FormControl,
  InputLabel,
  Select,
  MenuItem,
  Chip,
  Alert,
  CircularProgress,
  Divider,
  IconButton,
  Tooltip,
  ToggleButton,
  ToggleButtonGroup
} from '@mui/material';
import {
  CloudUpload,
  Download,
  Refresh,
  Palette,
  Brightness6,
  Contrast,
  InvertColors,
  AutoGraph,
  ColorLens,
  Delete
} from '@mui/icons-material';
import { styled } from '@mui/material/styles';
import API from '@/configs/API';

const VisuallyHiddenInput = styled('input')({
  clip: 'rect(0 0 0 0)',
  clipPath: 'inset(50%)',
  height: 1,
  overflow: 'hidden',
  position: 'absolute',
  bottom: 0,
  left: 0,
  whiteSpace: 'nowrap',
  width: 1,
});

const ImagePreview = styled('img')({
  maxWidth: '100%',
  maxHeight: '400px',
  objectFit: 'contain',
  borderRadius: '8px',
  boxShadow: '0 4px 8px rgba(0,0,0,0.1)',
});

interface ProcessingResult {
  success: boolean;
  message: string;
  processed_image?: string;
  H_channel?: string;
  S_channel?: string;
  V_channel?: string;
  hsv_channel?: string;
  applied_effects?: string[];
  settings?: {
    brightness?: number;
    contrast?: number;
  };
}

const ImageProcessor: React.FC = () => {
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [originalImage, setOriginalImage] = useState<string>('');
  const [processedImage, setProcessedImage] = useState<string>('');
  const [hsvChannels, setHsvChannels] = useState<{
    H?: string;
    S?: string;
    V?: string;
    combined?: string;
  }>({});
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string>('');
  const [success, setSuccess] = useState<string>('');
  // processing mode: frontend (canvas) or backend (API)
  const [processingMode, setProcessingMode] = useState<'frontend' | 'backend'>('backend');
  // processed images history
  const [history, setHistory] = useState<Array<{
    id: string;
    time: number;
    effects: string[];
    settings?: { brightness?: number; contrast?: number };
    dataUrl: string;
    fileName: string;
  }>>([]);
  
  // Controls
  const [brightness, setBrightness] = useState(0);
  const [contrast, setContrast] = useState(1.0);
  const [hsvChannel, setHsvChannel] = useState('all');
  const [selectedEffects, setSelectedEffects] = useState<string[]>([]);

  const availableEffects = [
    { value: 'grayscale', label: 'Đen trắng', icon: <Palette /> },
    { value: 'negative', label: 'Ảnh âm', icon: <InvertColors /> },
    { value: 'brightness', label: 'Độ sáng', icon: <Brightness6 /> },
    { value: 'contrast', label: 'Độ tương phản', icon: <Contrast /> },
    { value: 'histogram_eq', label: 'Cân bằng Histogram', icon: <AutoGraph /> }
  ];

  // Load history from localStorage on mount
  React.useEffect(() => {
    try {
      const raw = localStorage.getItem('image_processing_history');
      if (raw) {
        setHistory(JSON.parse(raw));
      }
    } catch {}
  }, []);

  // Persist history on change
  React.useEffect(() => {
    try {
      localStorage.setItem('image_processing_history', JSON.stringify(history));
    } catch {}
  }, [history]);

  const addToHistory = (dataUrl: string, effects: string[], settings?: { brightness?: number; contrast?: number }) => {
    const id = `${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
    setHistory(prev => [
      { id, time: Date.now(), effects, settings, dataUrl, fileName: selectedFile?.name || 'image' },
      ...prev
    ]);
  };

  const removeFromHistory = (id: string) => {
    setHistory(prev => prev.filter(item => item.id !== id));
  };

  // ===== Frontend (Canvas) processing helpers =====
  const imageFromFile = (file: File): Promise<HTMLImageElement> => {
    return new Promise((resolve, reject) => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = reject;
      const reader = new FileReader();
      reader.onload = e => {
        img.src = e.target?.result as string;
      };
      reader.onerror = reject;
      reader.readAsDataURL(file);
    });
  };

  const canvasProcess = async (
    file: File,
    processor: (data: ImageData) => ImageData
  ): Promise<string> => {
    const img = await imageFromFile(file);
    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas not supported');
    canvas.width = img.naturalWidth;
    canvas.height = img.naturalHeight;
    ctx.drawImage(img, 0, 0);
    const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
    const processed = processor(imageData);
    ctx.putImageData(processed, 0, 0);
    return canvas.toDataURL('image/jpeg', 0.92);
  };

  const procGrayscale = (data: ImageData): ImageData => {
    const d = data.data;
    for (let i = 0; i < d.length; i += 4) {
      const r = d[i], g = d[i + 1], b = d[i + 2];
      const y = 0.299 * r + 0.587 * g + 0.114 * b;
      d[i] = d[i + 1] = d[i + 2] = y;
    }
    return data;
  };

  const procNegative = (data: ImageData): ImageData => {
    const d = data.data;
    for (let i = 0; i < d.length; i += 4) {
      d[i] = 255 - d[i];
      d[i + 1] = 255 - d[i + 1];
      d[i + 2] = 255 - d[i + 2];
    }
    return data;
  };

  const procBrightnessContrast = (brightnessVal: number, contrastVal: number) => (data: ImageData): ImageData => {
    // brightnessVal: -100..100 (map to -255..255 roughly)
    // contrastVal: 0.1..3.0 as factor
    const d = data.data;
    const bOffset = (brightnessVal / 100) * 255;
    const c = contrastVal; // multiply factor
    for (let i = 0; i < d.length; i += 4) {
      d[i] = Math.max(0, Math.min(255, c * (d[i] - 128) + 128 + bOffset));
      d[i + 1] = Math.max(0, Math.min(255, c * (d[i + 1] - 128) + 128 + bOffset));
      d[i + 2] = Math.max(0, Math.min(255, c * (d[i + 2] - 128) + 128 + bOffset));
    }
    return data;
  };

  const hsvChannelOptions = [
    { value: 'all', label: 'Tất cả kênh HSV' },
    { value: 'H', label: 'Kênh H (Hue - Màu sắc)' },
    { value: 'S', label: 'Kênh S (Saturation - Độ bão hòa)' },
    { value: 'V', label: 'Kênh V (Value - Độ sáng)' }
  ];

  const handleFileChange = useCallback((event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (file) {
      // Validate file size (10MB limit)
      if (file.size > 10 * 1024 * 1024) {
        setError('Kích thước file không được vượt quá 10MB');
        return;
      }

      // Validate file type
      const allowedTypes = ['image/jpeg', 'image/jpg', 'image/png', 'image/bmp', 'image/tiff'];
      if (!allowedTypes.includes(file.type)) {
        setError('Định dạng file không được hỗ trợ. Chỉ chấp nhận: JPEG, PNG, BMP, TIFF');
        return;
      }

      setSelectedFile(file);
      setError('');
      setSuccess('');
      setProcessedImage('');
      setHsvChannels({});

      // Preview original image
      const reader = new FileReader();
      reader.onload = (e) => {
        setOriginalImage(e.target?.result as string);
      };
      reader.readAsDataURL(file);
    }
  }, []);

  const processImage = async (endpoint: string, additionalData: Record<string, any> = {}) => {
    if (!selectedFile) {
      setError('Vui lòng chọn một file ảnh');
      return;
    }

    setLoading(true);
    setError('');
    setSuccess('');

    try {
      const formData = new FormData();
      formData.append('image', selectedFile);

      // Add additional parameters
      Object.keys(additionalData).forEach(key => {
        if (key === 'effects') {
          formData.append(key, JSON.stringify(additionalData[key]));
        } else {
          formData.append(key, additionalData[key].toString());
        }
      });

      const response = await fetch(endpoint, {
        method: 'POST',
        body: formData
      });

      const data: ProcessingResult = await response.json();

      if (data.success) {
        if (data.processed_image) {
          setProcessedImage(data.processed_image);
        }
        
        // Handle HSV channels
        if (data.H_channel || data.S_channel || data.V_channel || data.hsv_channel) {
          setHsvChannels({
            H: data.H_channel,
            S: data.S_channel,
            V: data.V_channel,
            combined: data.hsv_channel
          });
        }

        setSuccess(data.message);
      } else {
        setError(data.message);
      }
    } catch (error) {
      setError('Lỗi kết nối đến server. Vui lòng thử lại.');
      console.error('Error processing image:', error);
    } finally {
      setLoading(false);
    }
  };

  const handleGrayscale = async () => {
    if (processingMode === 'frontend') {
      if (!selectedFile) { setError('Vui lòng chọn một file ảnh'); return; }
      setLoading(true);
      try {
        const dataUrl = await canvasProcess(selectedFile, procGrayscale);
        setProcessedImage(dataUrl);
        addToHistory(dataUrl, ['grayscale']);
        setSuccess('Xử lý (frontend) đen trắng thành công');
      } catch (e) {
        setError('Lỗi xử lý ảnh ở frontend');
      } finally { setLoading(false); }
    } else {
      processImage(API.IMAGE_PROCESSING.GRAYSCALE);
    }
  };

  const handleNegative = async () => {
    if (processingMode === 'frontend') {
      if (!selectedFile) { setError('Vui lòng chọn một file ảnh'); return; }
      setLoading(true);
      try {
        const dataUrl = await canvasProcess(selectedFile, procNegative);
        setProcessedImage(dataUrl);
        addToHistory(dataUrl, ['negative']);
        setSuccess('Xử lý (frontend) âm bản thành công');
      } catch (e) {
        setError('Lỗi xử lý ảnh ở frontend');
      } finally { setLoading(false); }
    } else {
      processImage(API.IMAGE_PROCESSING.NEGATIVE);
    }
  };

  const handleBrightnessContrast = async () => {
    if (processingMode === 'frontend') {
      if (!selectedFile) { setError('Vui lòng chọn một file ảnh'); return; }
      setLoading(true);
      try {
        const dataUrl = await canvasProcess(selectedFile, procBrightnessContrast(brightness, contrast));
        setProcessedImage(dataUrl);
        addToHistory(dataUrl, ['brightness', 'contrast'], { brightness, contrast });
        setSuccess('Xử lý (frontend) độ sáng/tương phản thành công');
      } catch (e) {
        setError('Lỗi xử lý ảnh ở frontend');
      } finally { setLoading(false); }
    } else {
      processImage(API.IMAGE_PROCESSING.BRIGHTNESS_CONTRAST, {
        brightness,
        contrast
      });
    }
  };

  const handleHSVChannels = () => {
    if (processingMode === 'frontend') {
      setError('Chuyển kênh HSV hiện chỉ hỗ trợ qua Backend');
      return;
    }
    processImage(API.IMAGE_PROCESSING.HSV_CHANNELS, { channel: hsvChannel });
  };

  const handleHistogramEqualization = () => {
    if (processingMode === 'frontend') {
      setError('Cân bằng Histogram hiện chỉ hỗ trợ qua Backend');
      return;
    }
    processImage(API.IMAGE_PROCESSING.HISTOGRAM_EQUALIZATION);
  };

  const handleMultipleEffects = async () => {
    if (selectedEffects.length === 0) {
      setError('Vui lòng chọn ít nhất một hiệu ứng');
      return;
    }

    if (processingMode === 'frontend') {
      if (!selectedFile) { setError('Vui lòng chọn một file ảnh'); return; }
      setLoading(true);
      try {
        // Compose processors in sequence
        const processors: ((d: ImageData) => ImageData)[] = [];
        selectedEffects.forEach(eff => {
          if (eff === 'grayscale') processors.push(procGrayscale);
          else if (eff === 'negative') processors.push(procNegative);
          else if (eff === 'brightness' || eff === 'contrast') processors.push(procBrightnessContrast(brightness, contrast));
        });

        const dataUrl = await (async () => {
          // Run all processors on the same canvas pipeline
          const img = await imageFromFile(selectedFile);
          const canvas = document.createElement('canvas');
          const ctx = canvas.getContext('2d');
          if (!ctx) throw new Error('Canvas not supported');
          canvas.width = img.naturalWidth;
          canvas.height = img.naturalHeight;
          ctx.drawImage(img, 0, 0);
          let imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
          processors.forEach(proc => { imageData = proc(imageData); });
          ctx.putImageData(imageData, 0, 0);
          return canvas.toDataURL('image/jpeg', 0.92);
        })();

        setProcessedImage(dataUrl);
        addToHistory(dataUrl, [...selectedEffects], { brightness, contrast });
        setSuccess('Áp dụng (frontend) nhiều hiệu ứng thành công');
      } catch (e) {
        setError('Lỗi xử lý ảnh ở frontend');
      } finally { setLoading(false); }
    } else {
      const additionalData: Record<string, any> = {
        effects: selectedEffects,
        brightness,
        contrast
      };
      processImage(API.IMAGE_PROCESSING.MULTIPLE_EFFECTS, additionalData);
    }
  };

  const handleDownload = async () => {
    if (!selectedFile) {
      setError('Vui lòng chọn một file ảnh');
      return;
    }

    setLoading(true);
    try {
      const formData = new FormData();
      formData.append('image', selectedFile);
      
      // Only send effects if there are any selected
      if (selectedEffects.length > 0) {
        formData.append('effects', JSON.stringify(selectedEffects));
      }
      
      // Always send brightness and contrast values
      formData.append('brightness', brightness.toString());
      formData.append('contrast', contrast.toString());

      // Debug logging
      console.log('Download request data:', {
        effects: selectedEffects,
        brightness: brightness,
        contrast: contrast,
        fileName: selectedFile.name,
        fileSize: selectedFile.size
      });

      const response = await fetch(API.IMAGE_PROCESSING.DOWNLOAD, {
        method: 'POST',
        body: formData
      });

      if (response.ok) {
        const blob = await response.blob();
        const url = window.URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `processed_${selectedFile.name}`;
        document.body.appendChild(a);
        a.click();
        window.URL.revokeObjectURL(url);
        document.body.removeChild(a);
        setSuccess('Tải xuống thành công!');
      } else {
        // Get more detailed error information
        const errorText = await response.text();
        console.error('Download error:', response.status, errorText);
        console.error('Response headers:', response.headers);
        setError(`Lỗi khi tải xuống file: ${response.status} - ${errorText}`);
      }
    } catch (error) {
      console.error('Download error:', error);
      setError('Lỗi kết nối khi tải xuống');
    } finally {
      setLoading(false);
    }
  };

  const handleEffectToggle = (effect: string) => {
    setSelectedEffects(prev => 
      prev.includes(effect) 
        ? prev.filter(e => e !== effect)
        : [...prev, effect]
    );
  };

  const resetAll = () => {
    setSelectedFile(null);
    setOriginalImage('');
    setProcessedImage('');
    setHsvChannels({});
    setBrightness(0);
    setContrast(1.0);
    setHsvChannel('all');
    setSelectedEffects([]);
    setError('');
    setSuccess('');
  };

  return (
    <Box sx={{ maxWidth: 1200, mx: 'auto', p: 3 }}>
      <Typography variant="h4" component="h1" gutterBottom align="center" sx={{ mb: 4 }}>
        🖼️ Ứng dụng Xử lý Ảnh
      </Typography>

      {/* Mode Toggle */}
      <Paper elevation={3} sx={{ p: 2, mb: 3, display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 2 }}>
        <Typography variant="subtitle1">Chế độ xử lý:</Typography>
        <ToggleButtonGroup
          color="primary"
          value={processingMode}
          exclusive
          onChange={(_, val) => { if (val) setProcessingMode(val); }}
        >
          <ToggleButton value="frontend">Frontend (Canvas)</ToggleButton>
          <ToggleButton value="backend">Backend (API)</ToggleButton>
        </ToggleButtonGroup>
      </Paper>

      {/* File Upload Section */}
      <Paper elevation={3} sx={{ p: 3, mb: 3 }}>
        <Typography variant="h6" gutterBottom>
          📁 Tải lên ảnh
        </Typography>
        <Box sx={{ display: 'flex', gap: 2, alignItems: 'center', flexWrap: 'wrap' }}>
          <Button
            component="label"
            variant="contained"
            startIcon={<CloudUpload />}
            size="large"
          >
            Chọn ảnh
            <VisuallyHiddenInput
              type="file"
              accept="image/*"
              onChange={handleFileChange}
            />
          </Button>
          
          {selectedFile && (
            <Typography variant="body2" color="text.secondary">
              📄 {selectedFile.name} ({(selectedFile.size / 1024 / 1024).toFixed(2)} MB)
            </Typography>
          )}

          <Tooltip title="Xóa tất cả và bắt đầu lại">
            <IconButton onClick={resetAll} color="error">
              <Delete />
            </IconButton>
          </Tooltip>
        </Box>

        {/* Alerts */}
        {error && (
          <Alert severity="error" sx={{ mt: 2 }} onClose={() => setError('')}>
            {error}
          </Alert>
        )}
        {success && (
          <Alert severity="success" sx={{ mt: 2 }} onClose={() => setSuccess('')}>
            {success}
          </Alert>
        )}
      </Paper>

      {/* Image Preview Section */}
      {(originalImage || processedImage) && (
        <Paper elevation={3} sx={{ p: 3, mb: 3 }}>
          <Typography variant="h6" gutterBottom>
            🖼️ Xem trước ảnh
          </Typography>
          <Grid container spacing={3}>
            {originalImage && (
              <Grid item xs={12} md={6}>
                <Typography variant="subtitle1" gutterBottom align="center">
                  Ảnh gốc
                </Typography>
                <Box sx={{ textAlign: 'center' }}>
                  <ImagePreview src={originalImage} alt="Original" />
                </Box>
              </Grid>
            )}
            {processedImage && (
              <Grid item xs={12} md={6}>
                <Typography variant="subtitle1" gutterBottom align="center">
                  Ảnh đã xử lý
                </Typography>
                <Box sx={{ textAlign: 'center' }}>
                  <ImagePreview src={processedImage} alt="Processed" />
                </Box>
              </Grid>
            )}
          </Grid>
        </Paper>
      )}

      {/* HSV Channels Display */}
      {(hsvChannels.H || hsvChannels.S || hsvChannels.V || hsvChannels.combined) && (
        <Paper elevation={3} sx={{ p: 3, mb: 3 }}>
          <Typography variant="h6" gutterBottom>
            🌈 Kênh HSV
          </Typography>
          <Grid container spacing={2}>
            {hsvChannels.H && (
              <Grid item xs={12} sm={6} md={3}>
                <Typography variant="subtitle2" align="center">Kênh H (Hue)</Typography>
                <Box sx={{ textAlign: 'center' }}>
                  <ImagePreview src={hsvChannels.H} alt="H Channel" style={{ maxHeight: '200px' }} />
                </Box>
              </Grid>
            )}
            {hsvChannels.S && (
              <Grid item xs={12} sm={6} md={3}>
                <Typography variant="subtitle2" align="center">Kênh S (Saturation)</Typography>
                <Box sx={{ textAlign: 'center' }}>
                  <ImagePreview src={hsvChannels.S} alt="S Channel" style={{ maxHeight: '200px' }} />
                </Box>
              </Grid>
            )}
            {hsvChannels.V && (
              <Grid item xs={12} sm={6} md={3}>
                <Typography variant="subtitle2" align="center">Kênh V (Value)</Typography>
                <Box sx={{ textAlign: 'center' }}>
                  <ImagePreview src={hsvChannels.V} alt="V Channel" style={{ maxHeight: '200px' }} />
                </Box>
              </Grid>
            )}
            {hsvChannels.combined && (
              <Grid item xs={12} sm={6} md={3}>
                <Typography variant="subtitle2" align="center">HSV Kết hợp</Typography>
                <Box sx={{ textAlign: 'center' }}>
                  <ImagePreview src={hsvChannels.combined} alt="HSV Combined" style={{ maxHeight: '200px' }} />
                </Box>
              </Grid>
            )}
          </Grid>
        </Paper>
      )}

      {/* Processing Controls */}
      <Grid container spacing={3}>
        {/* Basic Effects */}
        <Grid item xs={12} md={6}>
          <Card>
            <CardContent>
              <Typography variant="h6" gutterBottom>
                🎨 Hiệu ứng cơ bản
              </Typography>
              <Box sx={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
                <Button
                  variant="outlined"
                  startIcon={<Palette />}
                  onClick={handleGrayscale}
                  disabled={loading || !selectedFile}
                  fullWidth
                >
                  Chuyển đen trắng
                </Button>
                <Button
                  variant="outlined"
                  startIcon={<InvertColors />}
                  onClick={handleNegative}
                  disabled={loading || !selectedFile}
                  fullWidth
                >
                  Ảnh âm bản
                </Button>
                <Button
                  variant="outlined"
                  startIcon={<AutoGraph />}
                  onClick={handleHistogramEqualization}
                  disabled={loading || !selectedFile}
                  fullWidth
                >
                  Cân bằng Histogram
                </Button>
              </Box>
            </CardContent>
          </Card>
        </Grid>

        {/* Brightness/Contrast */}
        <Grid item xs={12} md={6}>
          <Card>
            <CardContent>
              <Typography variant="h6" gutterBottom>
                ☀️ Độ sáng & Tương phản
              </Typography>
              <Box sx={{ mb: 3 }}>
                <Typography gutterBottom>
                  Độ sáng: {brightness}
                </Typography>
                <Slider
                  value={brightness}
                  onChange={(_, value) => setBrightness(value as number)}
                  min={-100}
                  max={100}
                  step={1}
                  marks={[
                    { value: -100, label: '-100' },
                    { value: 0, label: '0' },
                    { value: 100, label: '100' }
                  ]}
                />
              </Box>
              <Box sx={{ mb: 3 }}>
                <Typography gutterBottom>
                  Độ tương phản: {contrast}
                </Typography>
                <Slider
                  value={contrast}
                  onChange={(_, value) => setContrast(value as number)}
                  min={0.1}
                  max={3.0}
                  step={0.1}
                  marks={[
                    { value: 0.1, label: '0.1' },
                    { value: 1.0, label: '1.0' },
                    { value: 3.0, label: '3.0' }
                  ]}
                />
              </Box>
              <Button
                variant="contained"
                startIcon={<Brightness6 />}
                onClick={handleBrightnessContrast}
                disabled={loading || !selectedFile}
                fullWidth
              >
                Áp dụng
              </Button>
            </CardContent>
          </Card>
        </Grid>

        {/* HSV Channels */}
        <Grid item xs={12} md={6}>
          <Card>
            <CardContent>
              <Typography variant="h6" gutterBottom>
                🌈 Không gian màu HSV
              </Typography>
              <FormControl fullWidth sx={{ mb: 2 }}>
                <InputLabel>Chọn kênh HSV</InputLabel>
                <Select
                  value={hsvChannel}
                  label="Chọn kênh HSV"
                  onChange={(e) => setHsvChannel(e.target.value)}
                >
                  {hsvChannelOptions.map((option) => (
                    <MenuItem key={option.value} value={option.value}>
                      {option.label}
                    </MenuItem>
                  ))}
                </Select>
              </FormControl>
              <Button
                variant="contained"
                startIcon={<ColorLens />}
                onClick={handleHSVChannels}
                disabled={loading || !selectedFile}
                fullWidth
              >
                Chuyển đổi HSV
              </Button>
            </CardContent>
          </Card>
        </Grid>

        {/* Multiple Effects */}
        <Grid item xs={12} md={6}>
          <Card>
            <CardContent>
              <Typography variant="h6" gutterBottom>
                ⚡ Nhiều hiệu ứng
              </Typography>
              <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
                Chọn các hiệu ứng để áp dụng cùng lúc:
              </Typography>
              <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 1, mb: 2 }}>
                {availableEffects.map((effect) => (
                  <Chip
                    key={effect.value}
                    label={effect.label}
                    icon={effect.icon}
                    variant={selectedEffects.includes(effect.value) ? "filled" : "outlined"}
                    color={selectedEffects.includes(effect.value) ? "primary" : "default"}
                    onClick={() => handleEffectToggle(effect.value)}
                    clickable
                  />
                ))}
              </Box>
              <Button
                variant="contained"
                startIcon={<Refresh />}
                onClick={handleMultipleEffects}
                disabled={loading || !selectedFile || selectedEffects.length === 0}
                fullWidth
              >
                Áp dụng hiệu ứng ({selectedEffects.length})
              </Button>
            </CardContent>
          </Card>
        </Grid>
      </Grid>

      {/* Download Section */}
      {(processedImage || selectedEffects.length > 0) && (
        <Paper elevation={3} sx={{ p: 3, mt: 3 }}>
          <Typography variant="h6" gutterBottom>
            💾 Tải xuống
          </Typography>
          <Button
            variant="contained"
            color="success"
            startIcon={<Download />}
            onClick={handleDownload}
            disabled={loading || !selectedFile}
            size="large"
          >
            Tải xuống ảnh đã xử lý
          </Button>
        </Paper>
      )}

      {/* History Gallery */}
      {history.length > 0 && (
        <Paper elevation={3} sx={{ p: 3, mt: 3 }}>
          <Typography variant="h6" gutterBottom>
            🗂️ Ảnh đã xử lý (lưu cục bộ)
          </Typography>
          <Grid container spacing={2}>
            {history.map(item => (
              <Grid item xs={12} sm={6} md={4} key={item.id}>
                <Card>
                  <CardContent>
                    <Typography variant="subtitle2" gutterBottom>
                      {new Date(item.time).toLocaleString()}
                    </Typography>
                    <Box sx={{ textAlign: 'center' }}>
                      <ImagePreview src={item.dataUrl} alt="Processed" />
                    </Box>
                    <Box sx={{ mt: 1, display: 'flex', flexWrap: 'wrap', gap: 0.5 }}>
                      {item.effects.map(eff => (
                        <Chip key={eff + item.id} size="small" label={eff} />
                      ))}
                    </Box>
                  </CardContent>
                  <CardActions sx={{ justifyContent: 'space-between' }}>
                    <Button size="small" startIcon={<Download />} onClick={() => {
                      const a = document.createElement('a');
                      a.href = item.dataUrl;
                      a.download = `processed_${item.fileName || 'image'}.jpg`;
                      document.body.appendChild(a);
                      a.click();
                      document.body.removeChild(a);
                    }}>Tải xuống</Button>
                    <Button size="small" color="error" startIcon={<Delete />} onClick={() => removeFromHistory(item.id)}>Xóa</Button>
                  </CardActions>
                </Card>
              </Grid>
            ))}
          </Grid>
        </Paper>
      )}

      {/* Loading Overlay */}
      {loading && (
        <Box
          sx={{
            position: 'fixed',
            top: 0,
            left: 0,
            right: 0,
            bottom: 0,
            backgroundColor: 'rgba(0, 0, 0, 0.5)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            zIndex: 9999
          }}
        >
          <Paper sx={{ p: 3, display: 'flex', alignItems: 'center', gap: 2 }}>
            <CircularProgress />
            <Typography>Đang xử lý ảnh...</Typography>
          </Paper>
        </Box>
      )}
    </Box>
  );
};

export default ImageProcessor;
