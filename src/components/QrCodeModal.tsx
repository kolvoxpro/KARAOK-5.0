import React, { useEffect, useState, useRef } from 'react';
import QRCode from 'qrcode';
import officialQrCodeImage from '../assets/images/QRCode_Facil.png';
import {
  X,
  Copy,
  Check,
  Smartphone,
  QrCode as QrIcon,
  Globe,
  Radio,
  Edit2,
  Save,
  AlertTriangle,
  Info,
  Upload,
  Image as ImageIcon,
  Printer,
  Download,
  Trash2,
  Sparkles,
  Share2
} from 'lucide-react';
import { KaraokeEvent } from '../types';
import { api } from '../services/api';
import { safeStorage } from '../utils/storage';
import { normalizeShareableUrl, buildMobileUrl } from '../utils/url';

interface QrCodeModalProps {
  isOpen: boolean;
  onClose: () => void;
  event: KaraokeEvent | null;
  onOpenMobileView: () => void;
}

export const QrCodeModal: React.FC<QrCodeModalProps> = ({
  isOpen,
  onClose,
  event,
  onOpenMobileView
}) => {
  const [modeTab, setModeTab] = useState<'cloud' | 'custom_image' | 'custom_url'>('cloud');
  const [customFullUrl, setCustomFullUrl] = useState('');
  const [customImage, setCustomImage] = useState<string>(() => {
    return safeStorage.getItem('karaoke50_custom_qr_image') || '';
  });
  const [showDuringSongs, setShowDuringSongs] = useState<boolean>(true);
  const [savedSuccess, setSavedSuccess] = useState(false);
  const [copied, setCopied] = useState(false);
  const [isPrinting, setIsPrinting] = useState(false);
  const [qrDataUrl, setQrDataUrl] = useState<string>('');
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Dynamic public shared URL using current active origin (auto-converts private ais-dev to shareable ais-pre)
  const getSharedCloudUrl = () => {
    if (typeof window !== 'undefined' && window.location.origin) {
      return normalizeShareableUrl(window.location.origin);
    }
    return '';
  };

  const defaultPublicUrl = getSharedCloudUrl();

  // Load existing network config and custom image
  useEffect(() => {
    if (isOpen) {
      const storedUrl = safeStorage.getItem('karaoke50_preferred_qr_url');
      const storedImage = safeStorage.getItem('karaoke50_custom_qr_image');

      if (storedImage && !storedImage.includes('qrcode_facil.png')) {
        setCustomImage(storedImage);
        setModeTab('custom_image');
      } else if (storedUrl && !storedUrl.includes('192.168.')) {
        setCustomFullUrl(normalizeShareableUrl(storedUrl));
      }

      api.getNetworkInfo().then((info) => {
        if (info.customQrImage && !info.customQrImage.includes('qrcode_facil.png')) {
          setCustomImage(info.customQrImage);
          setModeTab('custom_image');
        } else {
          setModeTab('cloud');
        }
        if (info.customUrl && !info.customUrl.includes('192.168.')) {
          setCustomFullUrl(normalizeShareableUrl(info.customUrl));
        }

        if (info.showQrDuringSongs !== undefined) {
          setShowDuringSongs(info.showQrDuringSongs);
        }
      });
    }
  }, [isOpen]);

  const sessionCode = event?.sessionCode || 'KARAOKE50';

  // Compute active base URL for QR Code
  const getActiveBaseUrl = () => {
    if (modeTab === 'custom_url' && customFullUrl.trim()) {
      return normalizeShareableUrl(customFullUrl.trim());
    }
    return defaultPublicUrl;
  };

  const effectiveBaseUrl = getActiveBaseUrl();
  const mobileUrl = buildMobileUrl(effectiveBaseUrl, sessionCode);

  // Generate QR Code image when in cloud or custom_url mode
  useEffect(() => {
    if (isOpen && mobileUrl) {
      QRCode.toDataURL(mobileUrl, {
        width: 380,
        margin: 2,
        errorCorrectionLevel: 'M',
        color: {
          dark: '#020617',
          light: '#ffffff'
        }
      })
        .then((url) => setQrDataUrl(url))
        .catch((err) => console.error('Erro ao gerar QR Code:', err));
    }
  }, [isOpen, mobileUrl]);

  // Handle image upload from file (e.g. QRCode_Fácil.png)
  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = (event) => {
      const dataUrl = event.target?.result as string;
      if (dataUrl) {
        setCustomImage(dataUrl);
        setModeTab('custom_image');
        safeStorage.setItem('karaoke50_custom_qr_image', dataUrl);
      }
    };
    reader.readAsDataURL(file);
  };

  const handleRemoveCustomImage = () => {
    setCustomImage('');
    setModeTab('cloud');
    safeStorage.removeItem('karaoke50_custom_qr_image');
  };

  const handleSaveAndBroadcast = async () => {
    const finalUrl = normalizeShareableUrl(modeTab === 'custom_url' ? customFullUrl.trim() : effectiveBaseUrl);
    const finalImage = modeTab === 'custom_image' ? customImage : '';

    safeStorage.setItem('karaoke50_preferred_qr_url', finalUrl);
    if (finalImage) {
      safeStorage.setItem('karaoke50_custom_qr_image', finalImage);
    } else {
      safeStorage.removeItem('karaoke50_custom_qr_image');
    }

    await api.setCustomQrConfig({
      url: finalUrl,
      image: finalImage,
      showQrDuringSongs: showDuringSongs
    });

    if (typeof window !== 'undefined' && 'BroadcastChannel' in window) {
      const ch = new BroadcastChannel('karaoke50_channel');
      ch.postMessage({
        type: 'QR_CONFIG_UPDATED',
        data: {
          url: finalUrl,
          image: finalImage,
          showQrDuringSongs: showDuringSongs
        }
      });
      ch.postMessage({ type: 'QR_URL_UPDATED', data: { url: finalUrl } });
    }

    setSavedSuccess(true);
    setTimeout(() => setSavedSuccess(false), 3000);
  };

  const handleCopyLink = () => {
    navigator.clipboard.writeText(mobileUrl);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const handleShareWhatsApp = () => {
    const text = encodeURIComponent(
      `🎤 *KARAOKÊ 5.0 - Peça Sua Música!*\n\nAponte seu celular ou acesse o link abaixo para escolher sua música no YouTube, entrar na fila e enviar reações ao vivo:\n\n👉 ${mobileUrl}`
    );
    window.open(`https://api.whatsapp.com/send?text=${text}`, '_blank');
  };

  const handleDownloadQr = () => {
    const imageToDownload = (modeTab === 'custom_image' && customImage) ? customImage : qrDataUrl;
    if (!imageToDownload) return;
    const link = document.createElement('a');
    link.href = imageToDownload;
    link.download = `QRCode_Karaoke50_${sessionCode}.png`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  const handlePrintFlyer = () => {
    window.print();
  };

  if (!isOpen) return null;

  const currentDisplayImage = (modeTab === 'custom_image' && customImage) ? customImage : qrDataUrl;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/85 backdrop-blur-md animate-fade-in overflow-y-auto">
      <div className="w-full max-w-xl bg-neutral-900 border border-neutral-800 rounded-3xl p-6 sm:p-8 shadow-2xl relative text-center my-auto max-h-[92vh] overflow-y-auto">
        <button
          onClick={onClose}
          className="absolute top-5 right-5 text-neutral-400 hover:text-white p-1 rounded-xl bg-neutral-800/80 hover:bg-neutral-700 transition-colors"
          aria-label="Fechar"
        >
          <X className="w-5 h-5" />
        </button>

        {/* Live status badge */}
        <div className="inline-flex items-center gap-1.5 px-3.5 py-1 rounded-full bg-emerald-950/80 border border-emerald-700 text-emerald-400 text-xs font-bold mb-3 shadow-sm">
          <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
          <Radio className="w-3.5 h-3.5" />
          <span>ACESSO DIRETO PARA O PÚBLICO CANTAR</span>
        </div>

        <h2 className="text-2xl sm:text-3xl font-extrabold font-display text-white">
          QR Code do Karaokê
        </h2>
        <p className="text-xs text-neutral-300 mt-1 mb-4 max-w-md mx-auto">
          As pessoas apontam a câmera do celular para entrar na fila, buscar músicas no YouTube e enviar reações ao vivo na TV!
        </p>

        {/* Tabs: Nuvem Automática | Carregar Imagem Própria | Link Próprio */}
        <div className="grid grid-cols-3 gap-1.5 bg-neutral-950 p-1.5 rounded-xl border border-neutral-800 mb-4 text-xs font-bold">
          <button
            onClick={() => setModeTab('cloud')}
            className={`py-2 px-2 rounded-lg flex items-center justify-center gap-1.5 transition-all ${
              modeTab === 'cloud'
                ? 'bg-rose-600 text-white shadow-md'
                : 'text-neutral-400 hover:text-white'
            }`}
          >
            <Globe className="w-3.5 h-3.5" />
            <span className="truncate">Nuvem Oficial</span>
          </button>

          <button
            onClick={() => setModeTab('custom_image')}
            className={`py-2 px-2 rounded-lg flex items-center justify-center gap-1.5 transition-all ${
              modeTab === 'custom_image'
                ? 'bg-cyan-500 text-neutral-950 shadow-md font-extrabold'
                : 'text-neutral-400 hover:text-white'
            }`}
          >
            <ImageIcon className="w-3.5 h-3.5" />
            <span className="truncate">Imagem Própria</span>
          </button>

          <button
            onClick={() => setModeTab('custom_url')}
            className={`py-2 px-2 rounded-lg flex items-center justify-center gap-1.5 transition-all ${
              modeTab === 'custom_url'
                ? 'bg-amber-500 text-neutral-950 shadow-md font-extrabold'
                : 'text-neutral-400 hover:text-white'
            }`}
          >
            <Edit2 className="w-3.5 h-3.5" />
            <span className="truncate">Link Próprio</span>
          </button>
        </div>

        {/* Tab 2: Custom Image Upload */}
        {modeTab === 'custom_image' && (
          <div className="p-4 bg-neutral-950 rounded-2xl border border-cyan-900/60 mb-4 text-left space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-cyan-400 flex items-center gap-1.5">
                <Upload className="w-4 h-4" />
                <span>Carregar sua imagem de QR Code (ex: QRCode_Fácil.png / flyer):</span>
              </span>
              {customImage && (
                <button
                  onClick={handleRemoveCustomImage}
                  className="text-[11px] text-rose-400 hover:text-rose-300 flex items-center gap-1 font-semibold"
                >
                  <Trash2 className="w-3 h-3" />
                  <span>Remover imagem</span>
                </button>
              )}
            </div>

            <div className="flex flex-col sm:flex-row items-center gap-3">
              <input
                ref={fileInputRef}
                type="file"
                accept="image/*"
                onChange={handleFileUpload}
                className="hidden"
                id="qr-file-input"
              />
              <label
                htmlFor="qr-file-input"
                className="w-full sm:w-auto px-4 py-2.5 rounded-xl bg-cyan-500 hover:bg-cyan-400 text-neutral-950 font-bold text-xs flex items-center justify-center gap-2 cursor-pointer transition-all shadow-md shadow-cyan-500/20"
              >
                <Upload className="w-4 h-4" />
                <span>Escolher Arquivo no Computador / Celular</span>
              </label>

              <span className="text-[11px] text-neutral-400">
                Suporta PNG, JPG, WEBP e SVG.
              </span>
            </div>

            {customImage && (
              <div className="flex items-center gap-2 text-xs text-emerald-400 font-semibold bg-emerald-950/40 p-2 rounded-lg border border-emerald-800">
                <Check className="w-4 h-4" />
                <span>Imagem carregada com sucesso! Esta imagem será exibida na tela da TV e nos cartazes.</span>
              </div>
            )}
          </div>
        )}

        {/* Tab 3: Custom URL Input */}
        {modeTab === 'custom_url' && (
          <div className="p-3.5 bg-neutral-950 rounded-2xl border border-neutral-800 mb-4 text-left space-y-2">
            <span className="text-xs font-bold text-amber-400 flex items-center gap-1.5">
              <Globe className="w-4 h-4" />
              <span>Digite Seu Link Próprio (ex: Ngrok, Cloudflare, Linktree ou Domínio):</span>
            </span>
            <input
              type="text"
              value={customFullUrl}
              onChange={(e) => setCustomFullUrl(e.target.value)}
              placeholder="https://meukaraoke.com ou https://meu-link.ngrok-free.app"
              className="w-full bg-neutral-900 border border-neutral-700 rounded-xl px-3 py-2 text-xs font-mono text-white focus:outline-none focus:border-amber-500"
            />
          </div>
        )}

        {/* QR Code Graphic Frame */}
        <div className="p-4 bg-white rounded-3xl inline-block shadow-2xl shadow-rose-950/40 mx-auto transition-transform hover:scale-[1.02] max-w-[280px]">
          {currentDisplayImage ? (
            <img
              src={currentDisplayImage}
              alt="QR Code Karaokê 5.0"
              className="w-56 h-56 sm:w-60 sm:h-60 object-contain mx-auto rounded-xl"
            />
          ) : (
            <div className="w-56 h-56 sm:w-60 sm:h-60 flex flex-col items-center justify-center text-neutral-500 gap-2">
              <QrIcon className="w-12 h-12 animate-pulse text-rose-500" />
              <span className="text-xs">Gerando QR Code...</span>
            </div>
          )}
        </div>

        {/* Checkbox: Show QR floating on screen during performances */}
        <div className="mt-4 p-3 bg-neutral-950 border border-neutral-800 rounded-2xl flex items-center justify-between text-left">
          <div className="space-y-0.5 pr-2">
            <div className="text-xs font-bold text-white flex items-center gap-1.5">
              <Sparkles className="w-3.5 h-3.5 text-cyan-400" />
              <span>Exibir QR Code flutuante no cantinho da TV durante as músicas</span>
            </div>
            <p className="text-[11px] text-neutral-400">
              Permite que convidados que chegarem no bar possam escanear a TV a qualquer instante sem interromper quem está cantando.
            </p>
          </div>
          <input
            type="checkbox"
            checked={showDuringSongs}
            onChange={(e) => setShowDuringSongs(e.target.checked)}
            className="w-5 h-5 rounded text-cyan-500 accent-cyan-500 shrink-0 cursor-pointer"
          />
        </div>

        {/* Step-by-step instructions for mobile screen */}
        <div className="mt-3 p-3 bg-neutral-950/90 border border-neutral-800 rounded-2xl text-left space-y-1.5">
          <div className="flex items-center gap-1.5 text-xs font-bold text-amber-400">
            <Info className="w-4 h-4 shrink-0" />
            <span>Como o público entra:</span>
          </div>
          <p className="text-[11px] text-neutral-300 leading-relaxed">
            1. O convidado aponta a câmera do celular para o QR Code.<br />
            2. A página abre direto no navegador do celular (sem instalar aplicativo e sem login).<br />
            3. Ele digita o nome, pesquisa qualquer música no YouTube, escolhe o tom e entra na fila!
          </p>
        </div>

        {/* URL Display */}
        <div className="mt-3 p-3 bg-neutral-950 border border-neutral-800 rounded-2xl text-left space-y-1">
          <div className="text-[10px] font-semibold text-neutral-400 uppercase tracking-wider flex items-center justify-between">
            <span className="flex items-center gap-1">
              <Radio className="w-3 h-3 text-emerald-400" />
              <span>Link do QR Code:</span>
            </span>
            <span className="text-rose-400 font-mono font-bold">Acesso Público</span>
          </div>

          <div
            className="text-xs font-mono text-white truncate bg-neutral-900 px-3 py-2 rounded-xl border border-neutral-800 select-all"
            title={mobileUrl}
          >
            {mobileUrl}
          </div>
        </div>

        {/* Action Buttons Row 1 */}
        <div className="mt-4 grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          <button
            onClick={handleSaveAndBroadcast}
            className="py-3 px-4 rounded-xl bg-rose-600 hover:bg-rose-500 text-white font-bold text-xs flex items-center justify-center gap-2 shadow-lg shadow-rose-600/25 transition-all cursor-pointer"
          >
            {savedSuccess ? (
              <>
                <Check className="w-4 h-4 text-emerald-300" />
                <span>Atualizado na TV e Projetor!</span>
              </>
            ) : (
              <>
                <Save className="w-4 h-4" />
                <span>Transmitir Esse QR Code para a TV</span>
              </>
            )}
          </button>

          <button
            onClick={handleCopyLink}
            className="py-3 px-4 rounded-xl bg-neutral-800 hover:bg-neutral-700 text-white font-bold text-xs flex items-center justify-center gap-2 transition-all cursor-pointer"
          >
            {copied ? (
              <>
                <Check className="w-4 h-4 text-emerald-400" />
                <span className="text-emerald-300">Link Copiado!</span>
              </>
            ) : (
              <>
                <Copy className="w-4 h-4 text-neutral-400" />
                <span>Copiar Link do Celular</span>
              </>
            )}
          </button>
        </div>

        {/* Action Buttons Row 2: WhatsApp, Download, Print, Test */}
        <div className="mt-2.5 grid grid-cols-2 sm:grid-cols-4 gap-2">
          <button
            onClick={handleShareWhatsApp}
            className="py-2.5 px-3 rounded-xl bg-emerald-600/90 hover:bg-emerald-500 text-white font-semibold text-xs flex items-center justify-center gap-1.5 transition-all cursor-pointer shadow-md shadow-emerald-900/30"
            title="Enviar convite para grupos de WhatsApp"
          >
            <Share2 className="w-3.5 h-3.5" />
            <span>WhatsApp</span>
          </button>

          <button
            onClick={handleDownloadQr}
            className="py-2.5 px-3 rounded-xl bg-neutral-800 hover:bg-neutral-700 text-neutral-200 font-semibold text-xs flex items-center justify-center gap-1.5 transition-all cursor-pointer"
            title="Baixar imagem PNG do QR Code"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Baixar PNG</span>
          </button>

          <button
            onClick={handlePrintFlyer}
            className="py-2.5 px-3 rounded-xl bg-neutral-800 hover:bg-neutral-700 text-neutral-200 font-semibold text-xs flex items-center justify-center gap-1.5 transition-all cursor-pointer"
            title="Imprimir plaquinhas de mesa para o bar"
          >
            <Printer className="w-3.5 h-3.5" />
            <span>Imprimir Placa</span>
          </button>

          <button
            onClick={onOpenMobileView}
            className="py-2.5 px-3 rounded-xl bg-cyan-500 hover:bg-cyan-400 text-neutral-950 font-black text-xs flex items-center justify-center gap-1.5 transition-all cursor-pointer shadow-md shadow-cyan-500/20"
            title="Abrir o modo celular no seu navegador para testar"
          >
            <Smartphone className="w-3.5 h-3.5" />
            <span>Testar Tela</span>
          </button>
        </div>
      </div>
    </div>
  );
};
