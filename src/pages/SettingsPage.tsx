import { useEffect, useState } from 'react';
import { CheckCircle2, KeyRound, PlugZap, Save } from 'lucide-react';
import { DEFAULT_SETTINGS, db, getOrInitSettings } from '../db/database';
import { MULTIMODAL_PRESETS, REASONING_PRESETS } from '../services/ai/presets';
import { testModelConnection } from '../services/ai/pipeline';
import type { AppSettings, ModelConfig } from '../types/models';

export function SettingsPage() {
  const [form, setForm] = useState<AppSettings>(DEFAULT_SETTINGS);
  const [savedTip, setSavedTip] = useState('');
  const [testingTarget, setTestingTarget] = useState<'multi' | 'reason' | null>(null);
  const [testResult, setTestResult] = useState<{
    ok: boolean;
    message: string;
  } | null>(null);

  useEffect(() => {
    void getOrInitSettings().then((s) => setForm(s));
  }, []);

  async function handleSave() {
    const next: AppSettings = {
      ...form,
      id: 'default',
      updatedAt: Date.now(),
    };
    await db.settings.put(next);
    setForm(next);
    setSavedTip('配置已保存到手机本地');
    setTimeout(() => setSavedTip(''), 2500);
  }

  function applyMultimodalPreset(presetId: string) {
    const p = MULTIMODAL_PRESETS.find((x) => x.id === presetId);
    if (!p) return;
    setForm((prev) => ({
      ...prev,
      multimodalModel: {
        ...prev.multimodalModel,
        provider: p.provider,
        baseUrl: p.baseUrl,
        modelName: p.modelName,
      },
    }));
  }

  function applyReasoningPreset(presetId: string) {
    const p = REASONING_PRESETS.find((x) => x.id === presetId);
    if (!p) return;
    setForm((prev) => ({
      ...prev,
      reasoningModel: {
        ...prev.reasoningModel,
        provider: p.provider,
        baseUrl: p.baseUrl,
        modelName: p.modelName,
      },
    }));
  }

  async function handleTest(target: 'multi' | 'reason') {
    setTestingTarget(target);
    setTestResult(null);
    const cfg: ModelConfig =
      target === 'multi' ? form.multimodalModel : form.reasoningModel;
    try {
      const reply = await testModelConnection(cfg);
      setTestResult({
        ok: true,
        message: `${target === 'multi' ? '识图/听音模型' : '整理/问答模型'} 测试成功：${reply}`,
      });
    } catch (err) {
      setTestResult({
        ok: false,
        message: err instanceof Error ? err.message : '连接失败',
      });
    } finally {
      setTestingTarget(null);
    }
  }

  return (
    <div className="col" style={{ gap: 12 }}>
      <div className="card col" style={{ gap: 10 }}>
        <div className="row" style={{ fontWeight: 700, fontSize: 15 }}>
          <KeyRound size={18} color="var(--primary)" />
          模型使用模式
        </div>
        <label
          className="row"
          style={{
            padding: 10,
            borderRadius: 10,
            background: form.useSingleModel ? 'var(--primary-soft)' : 'var(--surface-muted)',
            cursor: 'pointer',
          }}
        >
          <input
            type="checkbox"
            checked={form.useSingleModel}
            onChange={(e) =>
              setForm((prev) => ({ ...prev, useSingleModel: e.target.checked }))
            }
          />
          <div className="col" style={{ gap: 2 }}>
            <span style={{ fontWeight: 600, fontSize: 14 }}>
              用一个模型一站搞定（推荐新手开启）
            </span>
            <span className="muted" style={{ fontSize: 12 }}>
              开启后只需填下方一组 Gemini Key，识图、听录音、整理笔记、作业辅导全用它；关闭则可分别指定“识图听音”和“整理问答”两个不同模型。
            </span>
          </div>
        </label>
      </div>

      {/* 识图 / 听音模型配置 */}
      <div className="card col" style={{ gap: 10 }}>
        <div className="space-between">
          <span style={{ fontWeight: 700, fontSize: 15 }}>
            {form.useSingleModel ? '主模型配置（识图/听音/整理全能）' : '1. 识图 / 听音模型'}
          </span>
          <button
            className="btn btn-soft btn-sm"
            disabled={testingTarget !== null}
            onClick={() => handleTest('multi')}
          >
            <PlugZap size={14} />
            {testingTarget === 'multi' ? '测试中...' : '测试连接'}
          </button>
        </div>

        <div>
          <label className="field-label">快捷填充常用平台</label>
          <select
            className="select"
            defaultValue=""
            onChange={(e) => {
              if (e.target.value) applyMultimodalPreset(e.target.value);
            }}
          >
            <option value="">-- 选择一个预设模板 --</option>
            {MULTIMODAL_PRESETS.map((p) => (
              <option key={p.id} value={p.id}>
                {p.label}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label className="field-label">接口协议</label>
          <select
            className="select"
            value={form.multimodalModel.provider}
            onChange={(e) =>
              setForm((prev) => ({
                ...prev,
                multimodalModel: {
                  ...prev.multimodalModel,
                  provider: e.target.value as ModelConfig['provider'],
                },
              }))
            }
          >
            <option value="gemini">Google Gemini 原生协议（支持直传图片+长录音/录像）</option>
            <option value="openai_compatible">OpenAI 兼容协议（支持识图，不支持直传音频）</option>
          </select>
        </div>

        <div>
          <label className="field-label">API Base URL</label>
          <input
            className="input"
            value={form.multimodalModel.baseUrl}
            onChange={(e) =>
              setForm((prev) => ({
                ...prev,
                multimodalModel: { ...prev.multimodalModel, baseUrl: e.target.value },
              }))
            }
          />
        </div>

        <div>
          <label className="field-label">模型名称</label>
          <input
            className="input"
            value={form.multimodalModel.modelName}
            onChange={(e) =>
              setForm((prev) => ({
                ...prev,
                multimodalModel: { ...prev.multimodalModel, modelName: e.target.value },
              }))
            }
          />
        </div>

        <div>
          <label className="field-label">API Key（仅存本机）</label>
          <input
            className="input"
            type="password"
            placeholder="粘贴你的 API Key"
            value={form.multimodalModel.apiKey}
            onChange={(e) =>
              setForm((prev) => ({
                ...prev,
                multimodalModel: { ...prev.multimodalModel, apiKey: e.target.value },
              }))
            }
          />
        </div>
      </div>

      {/* 第二个模型配置（仅在关闭单模型模式时显示） */}
      {!form.useSingleModel && (
        <div className="card col" style={{ gap: 10 }}>
          <div className="space-between">
            <span style={{ fontWeight: 700, fontSize: 15 }}>
              2. 笔记整理 / 助教问答 / 作业辅导模型
            </span>
            <button
              className="btn btn-soft btn-sm"
              disabled={testingTarget !== null}
              onClick={() => handleTest('reason')}
            >
              <PlugZap size={14} />
              {testingTarget === 'reason' ? '测试中...' : '测试连接'}
            </button>
          </div>

          <div>
            <label className="field-label">快捷填充常用平台</label>
            <select
              className="select"
              defaultValue=""
              onChange={(e) => {
                if (e.target.value) applyReasoningPreset(e.target.value);
              }}
            >
              <option value="">-- 选择一个预设模板 --</option>
              {REASONING_PRESETS.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.label}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="field-label">接口协议</label>
            <select
              className="select"
              value={form.reasoningModel.provider}
              onChange={(e) =>
                setForm((prev) => ({
                  ...prev,
                  reasoningModel: {
                    ...prev.reasoningModel,
                    provider: e.target.value as ModelConfig['provider'],
                  },
                }))
              }
            >
              <option value="gemini">Google Gemini 原生协议</option>
              <option value="openai_compatible">OpenAI 兼容协议（DeepSeek / 通义 / Kimi 等）</option>
            </select>
          </div>

          <div>
            <label className="field-label">API Base URL</label>
            <input
              className="input"
              value={form.reasoningModel.baseUrl}
              onChange={(e) =>
                setForm((prev) => ({
                  ...prev,
                  reasoningModel: { ...prev.reasoningModel, baseUrl: e.target.value },
                }))
              }
            />
          </div>

          <div>
            <label className="field-label">模型名称</label>
            <input
              className="input"
              value={form.reasoningModel.modelName}
              onChange={(e) =>
                setForm((prev) => ({
                  ...prev,
                  reasoningModel: { ...prev.reasoningModel, modelName: e.target.value },
                }))
              }
            />
          </div>

          <div>
            <label className="field-label">API Key</label>
            <input
              className="input"
              type="password"
              placeholder="粘贴你的 API Key"
              value={form.reasoningModel.apiKey}
              onChange={(e) =>
                setForm((prev) => ({
                  ...prev,
                  reasoningModel: { ...prev.reasoningModel, apiKey: e.target.value },
                }))
              }
            />
          </div>
        </div>
      )}

      {/* Whisper 兜底语音转写配置 */}
      {form.multimodalModel.provider === 'openai_compatible' && (
        <div className="card col" style={{ gap: 10 }}>
          <label className="row" style={{ cursor: 'pointer', fontWeight: 700, fontSize: 14 }}>
            <input
              type="checkbox"
              checked={form.whisperFallback.enabled}
              onChange={(e) =>
                setForm((prev) => ({
                  ...prev,
                  whisperFallback: {
                    ...prev.whisperFallback,
                    enabled: e.target.checked,
                  },
                }))
              }
            />
            启用专用语音转写接口 (Whisper 兼容)
          </label>
          <span className="muted" style={{ fontSize: 12 }}>
            当识图模型选用了 OpenAI 兼容接口时，如需上传课堂录音，需开启此项（或把识图/听音模型改为 Gemini）。
          </span>

          {form.whisperFallback.enabled && (
            <>
              <div>
                <label className="field-label">Whisper Base URL</label>
                <input
                  className="input"
                  value={form.whisperFallback.baseUrl}
                  onChange={(e) =>
                    setForm((prev) => ({
                      ...prev,
                      whisperFallback: {
                        ...prev.whisperFallback,
                        baseUrl: e.target.value,
                      },
                    }))
                  }
                />
              </div>
              <div>
                <label className="field-label">转写模型名</label>
                <input
                  className="input"
                  value={form.whisperFallback.modelName}
                  onChange={(e) =>
                    setForm((prev) => ({
                      ...prev,
                      whisperFallback: {
                        ...prev.whisperFallback,
                        modelName: e.target.value,
                      },
                    }))
                  }
                />
              </div>
              <div>
                <label className="field-label">Whisper API Key</label>
                <input
                  className="input"
                  type="password"
                  value={form.whisperFallback.apiKey}
                  onChange={(e) =>
                    setForm((prev) => ({
                      ...prev,
                      whisperFallback: {
                        ...prev.whisperFallback,
                        apiKey: e.target.value,
                      },
                    }))
                  }
                />
              </div>
            </>
          )}
        </div>
      )}

      {testResult && (
        <div
          className="card"
          style={{
            background: testResult.ok ? 'var(--success-soft)' : 'var(--danger-soft)',
            borderColor: testResult.ok ? '#86efac' : '#fecaca',
            color: testResult.ok ? '#166534' : '#991b1b',
            fontSize: 13,
          }}
        >
          {testResult.message}
        </div>
      )}

      {savedTip && (
        <div
          className="row"
          style={{
            justifyContent: 'center',
            color: 'var(--success)',
            fontSize: 13,
            fontWeight: 600,
          }}
        >
          <CheckCircle2 size={16} />
          {savedTip}
        </div>
      )}

      <button className="btn btn-primary" onClick={handleSave}>
        <Save size={16} />
        保存设置
      </button>
    </div>
  );
}
