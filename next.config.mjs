const config = {
  poweredByHeader: false,
  env: {
    UNIMATE_PRODUCTION_ORIGIN: 'https://unimate.alwaysdata.net',
  },
  async redirects() {
    return [
      { source: '/login.html', destination: '/login', permanent: false },
      { source: '/chat.html', destination: '/chat', permanent: false },
    ]
  },
}

export default config
