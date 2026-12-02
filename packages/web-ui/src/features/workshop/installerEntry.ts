import { applyBrowserPackageEdit, installSelectedBrowserProject, workshopError } from './workshopSource'
import { runInstallWindow } from './installNavigation'

const status = document.querySelector('[role=status]')!
document.querySelector('button')!.addEventListener('click', () => window.close())

async function run() {
  try {
    await runInstallWindow(async request => {
      if ('document' in request) {
        status.textContent = '正在应用环境「' + request.document.name + '」'
        return applyBrowserPackageEdit(request)
      }
      status.textContent = '正在安装 ' + request.project.title + ' ' + request.input.version
      return installSelectedBrowserProject(request)
    })
    status.textContent = '已安装到此浏览器'
  } catch (error) {
    status.textContent = workshopError(error)
  } finally {
    document.querySelector('progress')!.remove()
    window.close()
  }
}

void run()
