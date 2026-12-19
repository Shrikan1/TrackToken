export const providerNames = {
  openai: 'OpenAI',
  anthropic: 'Anthropic',
  google: 'Google Gemini',
  mistral: 'Mistral',
  deepseek: 'DeepSeek',
  together: 'Together AI',
} as const;

export const workloadSteps = [
  {
    title: 'Describe your workload',
    description: 'Enter your model, monthly request volume, and average token counts, or start with a plain-English description.',
  },
  {
    title: 'Review your inputs',
    description: 'Check your workload details and confirm any AI-inferred values before calculating.',
  },
  {
    title: 'Explore estimated savings',
    description: 'Compare eligible model options and pricing strategies with their assumptions and sources.',
  },
] as const;

export const landingQuestions = [
  {
    question: 'Is my data stored?',
    answer: 'TrackToken stores structured workload inputs and results when it makes a shareable report. Anyone with the link can see the models, request volumes, and estimates. Email and optional contact information are stored privately if submitted. AI-assisted intake sends your description to the AI provider. Keep credentials and sensitive or proprietary details out of that description.',
  },
  {
    question: 'How accurate is this?',
    answer: 'Estimates use published list prices and the inputs you confirm. Actual bills depend on tokenization, cache hits, context thresholds, usage, and contract terms. Review the assumptions and pricing dates before using an estimate for budgeting.',
  },
  {
    question: 'Do I need an API key or an account?',
    answer: 'Manual entry and optional AI-assisted intake require neither. Email is optional after results for receiving a report link or expressing interest in follow-up.',
  },
  {
    question: 'Will a cheaper model match my current model’s quality?',
    answer: 'Task-specific evidence helps filter the options. Validate any suggested model on representative tasks from your workload before switching.',
  },
  {
    question: 'What if my workload is already optimized?',
    answer: 'The report shows the savings supported by the scenarios it evaluates, including zero. Eligible users can register interest in future price-drop notifications.',
  },
] as const;
