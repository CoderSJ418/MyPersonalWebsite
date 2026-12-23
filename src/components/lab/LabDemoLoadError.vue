<template>
  <div class="flex min-h-64 flex-col items-center justify-center gap-3 text-center" role="alert">
    <p class="font-medium text-black">没加载出来</p>
    <p class="text-sm text-black/50">检查一下网络再试，或者回实验室看别的。</p>
    <div class="mt-2 flex flex-wrap justify-center gap-3">
      <a
        href=""
        class="inline-flex min-h-11 items-center rounded-full bg-[#1a2ffb] px-5 py-2 font-medium text-white transition hover:bg-black focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1a2ffb]"
      >
        重新加载
      </a>
      <a
        href="/lab"
        class="inline-flex min-h-11 items-center rounded-full bg-off-white px-5 py-2 font-medium text-black transition hover:bg-black hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1a2ffb]"
      >
        返回交互实验室
      </a>
    </div>
  </div>
</template>
