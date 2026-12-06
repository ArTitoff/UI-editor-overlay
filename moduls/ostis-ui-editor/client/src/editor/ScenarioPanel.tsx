import { resolveMessage, useT } from '../i18n'
import type {
  ScenarioStep,
  ScenarioStepId,
} from '../scenario/interfaceScenario'

type ScenarioPanelProps = {
  steps: ScenarioStep[]
  html: string | null
  status: 'idle' | 'running' | 'passed' | 'failed'
  canRun: boolean
  onRun: () => void
  onClose: () => void
}

export function ScenarioPanel({
  steps,
  html,
  status,
  canRun,
  onRun,
  onClose,
}: ScenarioPanelProps) {
  const t = useT()
  const labels: Record<ScenarioStepId, string> = {
    create: t('scenario.step.create'),
    read: t('scenario.step.read'),
    edit: t('scenario.step.edit'),
    save: t('scenario.step.save'),
    verify: t('scenario.step.verify'),
    translate: t('scenario.step.translate'),
    cleanup: t('scenario.step.cleanup'),
  }

  return (
    <section className="scenario-panel" aria-live="polite">
      <div className="scenario-panel__head">
        <strong>{t('scenario.title')}</strong>
        <button
          type="button"
          className="scenario-panel__close"
          onClick={onClose}
          aria-label={t('scenario.close')}
          title={t('scenario.close')}
        >
          ×
        </button>
      </div>
      <p className="scenario-panel__hint">{t('scenario.hint')}</p>
      <div className="scenario-panel__actions">
        <button
          type="button"
          onClick={onRun}
          disabled={!canRun || status === 'running'}
        >
          {status === 'running' ? t('scenario.running') : t('scenario.run')}
        </button>
        {status === 'passed' ? (
          <span className="scenario-panel__result scenario-panel__result--ok">
            {t('scenario.passed')}
          </span>
        ) : null}
        {status === 'failed' ? (
          <span className="scenario-panel__result scenario-panel__result--error">
            {t('scenario.failed')}
          </span>
        ) : null}
      </div>
      {steps.length > 0 ? (
        <ol className="scenario-panel__steps">
          {steps.map((step) => (
            <li
              key={step.id}
              className={`scenario-step scenario-step--${step.status}`}
            >
              <span className="scenario-step__marker" aria-hidden="true" />
              <div>
                <div className="scenario-step__label">{labels[step.id]}</div>
                {step.error ? (
                  <div className="scenario-step__error">
                    {resolveMessage(step.error)}
                  </div>
                ) : null}
              </div>
            </li>
          ))}
        </ol>
      ) : (
        <p className="scenario-panel__empty">{t('scenario.empty')}</p>
      )}
      {html ? (
        <details className="scenario-panel__preview">
          <summary>{t('scenario.preview')}</summary>
          <iframe
            title={t('scenario.preview')}
            srcDoc={html}
            sandbox="allow-scripts"
          />
        </details>
      ) : null}
    </section>
  )
}
