import { t } from '../../packages/tabitomo-core/src/i18n';
import { ModalSurface } from './ui/ModalSurface';
import { useCallback, useEffect, useRef, useState } from 'react';
import { X, RotateCw } from 'lucide-react';
import { compressImage } from '../utils/image/imageCompression';

interface CameraPanelProps {
  isOpen: boolean;
  onClose: () => void;
  onCapture: (imageBase64: string) => void;
}

export const CameraPanel: React.FC<CameraPanelProps> = ({ isOpen, onClose, onCapture }) => {
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const [facingMode, setFacingMode] = useState<'user' | 'environment'>('environment');
  const [isLoading, setIsLoading] = useState(false);
  const [isCompressing, setIsCompressing] = useState(false);
  const [isReady, setIsReady] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const cameraGeneration = useRef(0);
  const attachVideo = useCallback((node: HTMLVideoElement | null) => {
    videoRef.current = node;
    if (node && streamRef.current) node.srcObject = streamRef.current;
  }, []);

  const startCamera = async (mode: 'user' | 'environment') => {
    const generation = ++cameraGeneration.current;
    try {
      setIsLoading(true);
      setIsReady(false);
      setCameraError(null);

      // Stop existing stream
      if (streamRef.current) {
        streamRef.current.getTracks().forEach(track => track.stop());
      }

      const stream = await navigator.mediaDevices.getUserMedia({
        video: {
          facingMode: mode,
          width: { ideal: 1920 },
          height: { ideal: 1080 },
        }
      });

      if (generation !== cameraGeneration.current) {
        stream.getTracks().forEach(track => track.stop());
        return;
      }
      streamRef.current = stream;

      if (videoRef.current) {
        videoRef.current.srcObject = stream;
      }

      setIsLoading(false);
    } catch (err) {
      if (generation !== cameraGeneration.current) return;
      console.error('Camera error:', err);
      setCameraError(t('Could not open the camera. Check camera access in your browser settings, then try again.'));
      setIsLoading(false);
    }
  };

  const stopCamera = () => {
    cameraGeneration.current += 1;
    if (streamRef.current) {
      streamRef.current.getTracks().forEach(track => track.stop());
      streamRef.current = null;
    }
  };

  const handleCapture = async () => {
    const generation = cameraGeneration.current;
    if (isReady && !isCompressing && videoRef.current?.videoWidth && videoRef.current.videoHeight) {
      const canvas = document.createElement('canvas');
      canvas.width = videoRef.current.videoWidth;
      canvas.height = videoRef.current.videoHeight;
      const ctx = canvas.getContext('2d');

      if (ctx) {
        ctx.drawImage(videoRef.current, 0, 0);

        try {
          setIsCompressing(true);

          // Compress using WASM-based mozjpeg
          // Max 1920px on longest side, quality 85 (excellent quality)
          const compressedImage = await compressImage(canvas, {
            maxWidth: 1920,
            maxHeight: 1920,
            quality: 85
          });

          if (generation === cameraGeneration.current) {
            onCapture(compressedImage);
            handleClose();
          }
        } catch (error) {
          console.error('Compression failed:', error);
          // Fallback to uncompressed if WASM fails
          if (generation === cameraGeneration.current) {
            const fallbackImage = canvas.toDataURL('image/jpeg', 0.85);
            onCapture(fallbackImage);
            handleClose();
          }
        } finally {
          setIsCompressing(false);
        }
      }
    }
  };

  const handleClose = () => {
    stopCamera();
    onClose();
  };

  const switchCamera = () => {
    const newMode = facingMode === 'environment' ? 'user' : 'environment';
    setFacingMode(newMode);
  };

  useEffect(() => {
    if (isOpen) {
      startCamera(facingMode);
    } else {
      stopCamera();
    }

    return () => {
      stopCamera();
    };
  }, [isOpen, facingMode]);

  if (!isOpen) return null;

  return (
    <ModalSurface title={t('Camera')} onClose={handleClose}>
    <div className="fixed inset-0 z-50 bg-black flex flex-col">
      {/* Header */}
      <div className="safe-camera-header absolute top-0 left-0 right-0 z-10 p-4 bg-gradient-to-b from-black/60 to-transparent">
        <div className="flex items-center justify-between">
          <button
            onClick={handleClose}
            aria-label={t('Close camera')}
            className="min-w-11 min-h-11 p-2 bg-indigo-500 text-white hover:bg-indigo-400 rounded-full transition-colors duration-200 cute-shadow"
          >
            <X className="w-5 h-5" />
          </button>
          <button
            onClick={switchCamera}
            aria-label={t('Switch camera')}
            disabled={isLoading || isCompressing}
            className="min-w-11 min-h-11 p-2 bg-indigo-500 text-white hover:bg-indigo-400 disabled:opacity-50 rounded-full transition-colors duration-200 cute-shadow"
          >
            <RotateCw className="w-5 h-5" />
          </button>
        </div>
      </div>

      {/* Camera Preview */}
      <div className="flex-1 relative overflow-hidden z-0">
        {isLoading && (
          <div role="status" aria-label={t('Opening camera')} className="absolute inset-0 flex items-center justify-center bg-black z-10">
            <div className="animate-spin h-12 w-12 border-4 border-white border-t-transparent rounded-full"></div>
          </div>
        )}
        {cameraError && <div className="absolute inset-0 flex flex-col items-center justify-center gap-4 p-8 text-white text-center bg-black z-10">
          <p role="alert">{cameraError}</p>
          <button onClick={() => void startCamera(facingMode)} className="min-h-11 px-5 rounded-xl bg-indigo-500 text-white">{t('Try again')}</button>
        </div>}
        {isCompressing && (
          <div className="absolute inset-0 flex items-center justify-center bg-black/80 z-20">
            <div className="flex flex-col items-center">
              <div className="animate-spin h-12 w-12 border-4 border-white border-t-transparent rounded-full"></div>
              <p className="text-white mt-4 text-sm">{t('Compressing...')}</p>
            </div>
          </div>
        )}
        <video
          ref={attachVideo}
          autoPlay
          playsInline
          muted
          onLoadedData={() => setIsReady(true)}
          className="w-full h-full object-cover"
        />
      </div>

      {/* Bottom Controls */}
      <div className="safe-camera-footer absolute bottom-0 left-0 right-0 z-10 p-8 bg-gradient-to-t from-black/60 to-transparent">
        <div className="flex items-center justify-center">
          <button
            onClick={handleCapture}
            aria-label={t('Take photo')}
            disabled={!isReady || isLoading || isCompressing}
            className="w-16 h-16 rounded-full bg-white hover:bg-gray-50 disabled:opacity-40 transition-colors duration-200 cute-shadow flex items-center justify-center"
          >
            <div className="w-12 h-12 rounded-full bg-indigo-500 hover:bg-indigo-400 transition-colors duration-200"></div>
          </button>
        </div>
      </div>
    </div>
    </ModalSurface>
  );
};
