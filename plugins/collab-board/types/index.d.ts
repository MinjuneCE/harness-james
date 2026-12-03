/** 목록 거르기: 'all' 전체, 'open' 열림, 'doing' 진행, 'done' 끝남, 또는 역할 이름 하나(역할은 pane-collab 설정이 정한다). */
export type BoardFilter = string

declare module 'claude-code' {
  interface PluginState {
    'collab-board': {
      /** 전체 목록의 거르기. */
      filter: BoardFilter
      /** 전체 목록을 펼쳤는지. */
      isListOpen: boolean
      /** 전체 목록 창의 첫 줄(자체 스크롤). */
      listOffset: number
      /** 상세 화면에 띄운 항목 번호, 빈 글이면 목록 화면. */
      detailId: string
      /** 상세 화면 창의 첫 줄(자체 스크롤). */
      detailOffset: number
    }
  }
}
