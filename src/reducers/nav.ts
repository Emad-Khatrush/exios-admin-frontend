import { CLOSE_SIDEBAR, OPEN_SIDEBAR, TOGGLE_SIDEBAR } from "../constants/actions";

type INavbar = {
  isSidebarOpen: boolean
}

export const initialState: INavbar = {
  // The phone drawer starts closed; on a computer the menu is always shown (it can shrink to icons)
  isSidebarOpen: false
};

export const nav = (state: INavbar = initialState, action: any) => {
  switch(action.type) {
    case TOGGLE_SIDEBAR: {
      return {
        ...state,
        isSidebarOpen: !state.isSidebarOpen
      }
    }

    case OPEN_SIDEBAR: {
      return {
        ...state,
        isSidebarOpen: true
      }
    }

    case CLOSE_SIDEBAR: {
      return {
        ...state,
        isSidebarOpen: false
      }
    }

    default:
      return state;
  }
}