# Jarvis AI - Web & CLI Assistant

A modular AI assistant with a web UI (Express + browser) and a CLI, capable of creating files/folders, running commands, and generating code.

## Features

- 🗂️ **File & Folder Management**: Create, delete, and manage files and directories
- 🤖 **AI-Powered Code Generation**: Generate starter code using GPT/Gemini
- ⚡ **Terminal Command Execution**: Safely run system commands
- 🌐 **App & Website Opening**: Launch applications and websites
- 📝 **Action Logging**: Track all performed actions
- 🎯 **Voice Support**: Text-to-speech and voice-to-text (planned)

## Quick Start

### Installation

```bash
# Install dependencies
npm install

# Copy environment file
cp env.example .env

# Edit .env with your API keys
nano .env
```

### Configuration

Edit `.env` file with your API keys:

```env
AI_API_KEY=your_openrouter_key
AI_API_URL=https://openrouter.ai/api/v1/chat/completions
AI_MODEL=gpt-3.5-turbo
```

### Usage

```bash
# Start CLI
npm run start

# Start Web Server
npm run server
```

## CLI Commands

### File Operations
```
> create folder test-app
> delete file ./test.txt
> create file ./config.json
```

### Code Generation
```
> create react app in ./portfolio
> generate python script for data analysis
> create express server
```

### System Commands
```
> open chrome
> run ls -la
> open https://github.com
```

## Project Structure

```
jarvis-ai/
├── cli/                  # CLI interface
│   └── index.js          # Input/output logic
├── web/                  # Web server & (placeholder) frontend
│   └── server.js         # Express backend + static
│   └── src/              # Frontend placeholders
│       ├── App.jsx
│       ├── mic.js
│       ├── tts.js
│       └── wakeword.js
├── core/                 # Core logic
│   ├── agent.js          # Command router
│   ├── tasks.js          # File and system operations
│   ├── ai.js             # GPT/Gemini integration
│   ├── codegen.js        # Code generation logic
│   ├── voice.js          # Voice-to-text (planned)
│   └── speech.js         # Text-to-speech (planned)
├── utils/                # Utility files
│   └── logger.js         # Logging helper
├── .env                  # API keys and env variables
├── package.json          # Project config
└── README.md             # Project guide
```

## Safety Features

- ✅ Confirmation prompts for deletions
- ✅ Command validation before execution
- ✅ Error handling and logging
- ✅ Safe file operations
 - ✅ Web API endpoints for commands and AI

## Contributing

1. Fork the repository
2. Create a feature branch
3. Make your changes
4. Test thoroughly
5. Submit a pull request

## License

MIT License - see LICENSE file for details.
