cmake_minimum_required(VERSION 3.22.1)
project(genesis_native CXX)

add_library(genesismotor SHARED surfacenets.cpp meshclean.cpp volume.cpp segment.cpp meshtools.cpp refine.cpp render.cpp jni_bridge.cpp)
target_compile_options(genesismotor PRIVATE -O3)
find_package(Threads REQUIRED)
target_link_libraries(genesismotor log android Threads::Threads)
